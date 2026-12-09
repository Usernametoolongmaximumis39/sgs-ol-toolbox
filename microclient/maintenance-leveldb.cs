using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;

internal static class MaintenanceLevelDb
{
    private const int LogBlockSize = 32768;
    private const int LogHeaderSize = 7;
    private const int TableFooterSize = 48;
    private const ulong TableMagic = 0xdb4775248b80fb57UL;
    private const ulong MaxSequence = (1UL << 56) - 1;
    private const int MaxFileSize = 64 * 1024 * 1024;
    private const int MaxManifestSize = 8 * 1024 * 1024;
    private const int MaxRecordSize = 32 * 1024 * 1024;
    private const int MaxTotalBytes = 192 * 1024 * 1024;
    private const int MaxKeySize = 64 * 1024;
    private const int MaxFiles = 1024;
    private const int MaxEntries = 200000;
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    private static readonly uint[] CrcTable = BuildCrcTable();

    internal static Dictionary<string, string> Read(string folder)
    {
        return Read(folder, key => true);
    }

    internal static Dictionary<string, string> Read(string folder, Func<string, bool> includeKey)
    {
        if (includeKey == null) throw new ArgumentNullException("includeKey");
        if ((File.GetAttributes(folder) & FileAttributes.ReparsePoint) != 0) throw Invalid();

        var snapshot = new Snapshot(folder, includeKey);
        string manifestName = snapshot.ReadCurrent();
        var manifest = new Manifest();
        ReadLog(snapshot.ReadFile(manifestName, MaxManifestSize, true), manifest.Apply);
        if (!manifest.Complete) throw Invalid();

        Dictionary<ulong, string> logs = snapshot.FindLogs(manifest);
        foreach (KeyValuePair<ulong, TableFile> table in manifest.Tables)
        {
            string fileName = NumberName(table.Key);
            string tableName = File.Exists(Path.Combine(folder, fileName + ".ldb")) ? fileName + ".ldb" : fileName + ".sst";
            byte[] tableBytes = snapshot.ReadFile(tableName, MaxFileSize, false);
            if ((ulong)tableBytes.Length != table.Value.Size) throw Invalid();
            snapshot.ReadTable(tableBytes);
        }
        foreach (string logName in logs.Values)
            ReadLog(snapshot.ReadFile(logName, MaxFileSize, true), snapshot.ReadBatch);

        snapshot.Verify(manifestName, manifest, logs);
        return snapshot.Values();
    }

    private static InvalidDataException Invalid()
    {
        return new InvalidDataException("Unsupported, changing, or damaged LevelDB storage.");
    }

    private static string NumberName(ulong number)
    {
        return number.ToString("D6", CultureInfo.InvariantCulture);
    }

    private static bool TryFileNumber(string name, out ulong number)
    {
        return ulong.TryParse(name, NumberStyles.None, CultureInfo.InvariantCulture, out number)
            && number != 0 && name == NumberName(number);
    }

    private sealed class Snapshot
    {
        private readonly string folder;
        private readonly Func<string, bool> includeKey;
        private readonly Dictionary<string, long> mutableFiles = new Dictionary<string, long>(StringComparer.Ordinal);
        private readonly Dictionary<string, VersionedValue> latest = new Dictionary<string, VersionedValue>(StringComparer.Ordinal);
        private int readBytes;
        private int expandedBytes;
        private int entries;

        internal Snapshot(string folder, Func<string, bool> includeKey)
        {
            this.folder = folder;
            this.includeKey = includeKey;
        }

        internal byte[] ReadFile(string name, int maximum, bool rememberLength)
        {
            string path = Path.Combine(folder, name);
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) throw Invalid();
            using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                long length = stream.Length;
                if (length > maximum || length > MaxTotalBytes - readBytes) throw Invalid();
                var bytes = new byte[(int)length];
                int written = 0;
                while (written != bytes.Length)
                {
                    int amount = stream.Read(bytes, written, bytes.Length - written);
                    if (amount == 0) throw Invalid();
                    written += amount;
                }
                if (stream.Length != length) throw Invalid();
                readBytes += bytes.Length;
                if (rememberLength) mutableFiles.Add(name, length);
                return bytes;
            }
        }

        internal string ReadCurrent()
        {
            byte[] bytes = ReadFile("CURRENT", 64, false);
            if (bytes.Length < 11 || bytes[bytes.Length - 1] != '\n') throw Invalid();
            string name = Encoding.ASCII.GetString(bytes, 0, bytes.Length - 1);
            ulong number;
            if (!name.StartsWith("MANIFEST-", StringComparison.Ordinal)
                || !TryFileNumber(name.Substring(9), out number)) throw Invalid();
            return name;
        }

        internal Dictionary<ulong, string> FindLogs(Manifest manifest)
        {
            var logs = new Dictionary<ulong, string>();
            int inspected = 0;
            foreach (string path in Directory.EnumerateFiles(folder, "*.log", SearchOption.TopDirectoryOnly))
            {
                if (++inspected > MaxFiles) throw Invalid();
                string name = Path.GetFileName(path);
                ulong number;
                if (string.Equals(Path.GetExtension(name), ".log", StringComparison.OrdinalIgnoreCase)
                    && TryFileNumber(Path.GetFileNameWithoutExtension(name), out number)
                    && (number >= manifest.Log || number == manifest.PreviousLog))
                    logs.Add(number, name);
            }
            if (manifest.Log != 0 && !logs.ContainsKey(manifest.Log)) throw Invalid();
            if (manifest.PreviousLog != 0 && !logs.ContainsKey(manifest.PreviousLog)) throw Invalid();
            return logs;
        }

        internal void Verify(string manifestName, Manifest manifest, Dictionary<ulong, string> logs)
        {
            if (ReadCurrent() != manifestName) throw Invalid();
            Dictionary<ulong, string> currentLogs = FindLogs(manifest);
            if (currentLogs.Count != logs.Count) throw Invalid();
            foreach (KeyValuePair<ulong, string> pair in logs)
            {
                string name;
                if (!currentLogs.TryGetValue(pair.Key, out name) || name != pair.Value) throw Invalid();
            }
            foreach (KeyValuePair<string, long> file in mutableFiles)
            {
                var info = new FileInfo(Path.Combine(folder, file.Key));
                if ((info.Attributes & FileAttributes.ReparsePoint) != 0 || info.Length != file.Value) throw Invalid();
            }
        }

        private void Expand(int amount)
        {
            if (amount > MaxTotalBytes - expandedBytes) throw Invalid();
            expandedBytes += amount;
        }

        private void Add(ulong sequence, byte kind, byte[] key, int keyOffset, int keyLength, Reader data, int valueLength)
        {
            if (++entries > MaxEntries || keyLength > MaxKeySize || valueLength > MaxRecordSize) throw Invalid();
            Expand(keyLength);
            string name = Utf8.GetString(key, keyOffset, keyLength);
            int offset = data.Offset;
            data.Skip(valueLength);
            if (!includeKey(name)) return;

            VersionedValue existing;
            if (latest.TryGetValue(name, out existing))
            {
                if (existing.Sequence > sequence) return;
                if (existing.Sequence == sequence)
                {
                    if (!existing.Matches(kind, data.Bytes, offset, valueLength)) throw Invalid();
                    return;
                }
            }

            byte[] value = null;
            if (kind == 1)
            {
                Expand(valueLength);
                value = new byte[valueLength];
                Buffer.BlockCopy(data.Bytes, offset, value, 0, valueLength);
            }
            latest[name] = new VersionedValue(sequence, value);
        }

        internal Dictionary<string, string> Values()
        {
            var result = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (KeyValuePair<string, VersionedValue> pair in latest)
                if (pair.Value.Value != null) result.Add(pair.Key, Utf8.GetString(pair.Value.Value));
            return result;
        }

        internal void ReadBatch(Reader batch)
        {
            ulong sequence = batch.UInt64();
            uint count = batch.UInt32();
            if (sequence > MaxSequence || count > MaxEntries || (count > 0 && count - 1UL > MaxSequence - sequence))
                throw Invalid();

            for (uint index = 0; index < count; index++)
            {
                byte kind = batch.Byte();
                if (kind > 1) throw Invalid();
                int keyLength = batch.Size();
                int keyOffset = batch.Offset;
                batch.Skip(keyLength);
                int valueLength = kind == 1 ? batch.Size() : 0;
                Add(sequence + index, kind, batch.Bytes, keyOffset, keyLength, batch, valueLength);
            }
            if (!batch.AtEnd) throw Invalid();
        }

        internal void ReadTable(byte[] table)
        {
            if (table.Length < TableFooterSize) throw Invalid();
            int footer = table.Length - TableFooterSize;
            var magic = new Reader(table, table.Length - 8, 8);
            if (magic.UInt64() != TableMagic) throw Invalid();
            var handles = new Reader(table, footer, TableFooterSize - 8);
            BlockHandle metaIndex = ReadHandle(handles);
            BlockHandle index = ReadHandle(handles);
            if (metaIndex.End > index.Offset || index.End > footer) throw Invalid();
            ReadBlock(table, metaIndex);

            int nextDataOffset = 0;
            ReadEntries(ReadBlock(table, index), (key, blockEntry, length) =>
            {
                var value = new Reader(blockEntry.Bytes, blockEntry.Offset, length);
                BlockHandle data = ReadHandle(value);
                blockEntry.Skip(length);
                if (!value.AtEnd || data.Offset < nextDataOffset || data.End > metaIndex.Offset) throw Invalid();
                nextDataOffset = data.End;
                ReadEntries(ReadBlock(table, data), (internalKey, record, valueLength) =>
                {
                    int keyLength = internalKey.Length - 8;
                    if (keyLength < 0) throw Invalid();
                    ulong trailer = ReadUInt64(internalKey, keyLength);
                    byte kind = (byte)trailer;
                    if (kind > 1 || (kind == 0 && valueLength != 0)) throw Invalid();
                    Add(trailer >> 8, kind, internalKey, 0, keyLength, record, valueLength);
                });
            });
        }

        private byte[] ReadBlock(byte[] table, BlockHandle handle)
        {
            int trailer = handle.Offset + handle.Length;
            byte kind = table[trailer];
            if (MaskedCrc(table, handle.Offset, handle.Length + 1) != ReadUInt32(table, trailer + 1)) throw Invalid();
            if (kind == 1)
            {
                var compressed = new Reader(table, handle.Offset, handle.Length);
                int length = compressed.Size();
                if (length > MaxRecordSize) throw Invalid();
                Expand(length);
                return Snappy(compressed, length);
            }
            if (kind != 0) throw Invalid();
            Expand(handle.Length);
            var block = new byte[handle.Length];
            Buffer.BlockCopy(table, handle.Offset, block, 0, handle.Length);
            return block;
        }

        private void ReadEntries(byte[] block, Action<byte[], Reader, int> visit)
        {
            if (block.Length < 4) throw Invalid();
            int end = block.Length - 4;
            uint restartCount = ReadUInt32(block, end);
            if (restartCount > end / 4 || restartCount > MaxEntries) throw Invalid();
            int restartStart = end - (int)restartCount * 4;
            if (restartStart == 0)
            {
                if (restartCount > 1 || (restartCount == 1 && ReadUInt32(block, 0) != 0)) throw Invalid();
                return;
            }
            if (restartCount == 0 || ReadUInt32(block, restartStart) != 0) throw Invalid();

            var cursor = new Reader(block, 0, restartStart);
            var lastKey = new byte[0];
            int restartOffset = restartStart;
            while (!cursor.AtEnd)
            {
                uint restart = restartOffset < end ? ReadUInt32(block, restartOffset) : (uint)restartStart;
                if (restart >= restartStart && restartOffset < end) throw Invalid();
                if (restart < cursor.Offset) throw Invalid();
                int position = cursor.Offset;
                int shared = cursor.Size();
                int different = cursor.Size();
                int valueLength = cursor.Size();
                if (position == restart)
                {
                    if (shared != 0) throw Invalid();
                    restartOffset += 4;
                }
                if (shared > lastKey.Length || different > MaxKeySize + 8 - shared) throw Invalid();
                Expand(shared + different);
                var key = new byte[shared + different];
                Buffer.BlockCopy(lastKey, 0, key, 0, shared);
                cursor.CopyTo(key, shared, different);
                cursor.Require(valueLength);
                visit(key, cursor, valueLength);
                lastKey = key;
            }
            if (restartOffset != end) throw Invalid();
        }
    }

    private sealed class VersionedValue
    {
        internal readonly ulong Sequence;
        internal readonly byte[] Value;

        internal VersionedValue(ulong sequence, byte[] value)
        {
            Sequence = sequence;
            Value = value;
        }

        internal bool Matches(byte kind, byte[] bytes, int offset, int length)
        {
            if (kind == 0) return Value == null;
            if (Value == null || Value.Length != length) return false;
            for (int index = 0; index < length; index++)
                if (Value[index] != bytes[offset + index]) return false;
            return true;
        }
    }

    private sealed class Manifest
    {
        private bool hasComparator, hasLog, hasNext, hasSequence;
        internal ulong Log, PreviousLog;
        internal readonly Dictionary<ulong, TableFile> Tables = new Dictionary<ulong, TableFile>();

        internal bool Complete { get { return hasComparator && hasLog && hasNext && hasSequence; } }

        internal void Apply(Reader edit)
        {
            var deleted = new List<KeyValuePair<ulong, int>>();
            var added = new List<KeyValuePair<ulong, TableFile>>();
            while (!edit.AtEnd)
            {
                switch (edit.Varint(5))
                {
                    case 1:
                        int length = edit.Size();
                        if (length != "leveldb.BytewiseComparator".Length
                            || edit.TakeText(length) != "leveldb.BytewiseComparator") throw Invalid();
                        hasComparator = true;
                        break;
                    case 2:
                        Log = edit.Varint(10);
                        hasLog = true;
                        break;
                    case 3:
                        if (edit.Varint(10) == 0) throw Invalid();
                        hasNext = true;
                        break;
                    case 4:
                        if (edit.Varint(10) > MaxSequence) throw Invalid();
                        hasSequence = true;
                        break;
                    case 5:
                        Level(edit);
                        edit.Skip(edit.Size());
                        break;
                    case 6:
                        int deletedLevel = Level(edit);
                        ulong deletedNumber = edit.Varint(10);
                        deleted.Add(new KeyValuePair<ulong, int>(deletedNumber, deletedLevel));
                        break;
                    case 7:
                        int addedLevel = Level(edit);
                        ulong addedNumber = edit.Varint(10);
                        ulong size = edit.Varint(10);
                        if (addedNumber == 0 || size < TableFooterSize || size > MaxFileSize) throw Invalid();
                        edit.Skip(edit.Size());
                        edit.Skip(edit.Size());
                        added.Add(new KeyValuePair<ulong, TableFile>(addedNumber, new TableFile(addedLevel, size)));
                        break;
                    case 9:
                        PreviousLog = edit.Varint(10);
                        break;
                    default:
                        throw Invalid();
                }
                if (added.Count + deleted.Count > MaxFiles * 2) throw Invalid();
            }

            // A VersionEdit applies deletions before additions, including moves between levels.
            foreach (KeyValuePair<ulong, int> change in deleted)
            {
                TableFile existing;
                if (Tables.TryGetValue(change.Key, out existing) && existing.Level == change.Value) Tables.Remove(change.Key);
            }
            foreach (KeyValuePair<ulong, TableFile> change in added)
            {
                TableFile existing;
                if (Tables.TryGetValue(change.Key, out existing)
                    && (existing.Level != change.Value.Level || existing.Size != change.Value.Size)) throw Invalid();
                Tables[change.Key] = change.Value;
            }
            if (Tables.Count > MaxFiles) throw Invalid();
        }

        private static int Level(Reader edit)
        {
            ulong level = edit.Varint(5);
            if (level >= 7) throw Invalid();
            return (int)level;
        }
    }

    private struct TableFile
    {
        internal readonly int Level;
        internal readonly ulong Size;

        internal TableFile(int level, ulong size)
        {
            Level = level;
            Size = size;
        }
    }

    private struct BlockHandle
    {
        internal readonly int Offset, Length;
        internal int End { get { return Offset + Length + 5; } }

        internal BlockHandle(int offset, int length)
        {
            Offset = offset;
            Length = length;
        }
    }

    private static BlockHandle ReadHandle(Reader reader)
    {
        ulong offset = reader.Varint(10);
        ulong size = reader.Varint(10);
        if (offset > MaxFileSize || size > MaxRecordSize || size == 0) throw Invalid();
        return new BlockHandle((int)offset, (int)size);
    }

    private static void ReadLog(byte[] bytes, Action<Reader> visit)
    {
        using (var fragments = new MemoryStream())
        {
            bool joining = false;
            for (int block = 0; block < bytes.Length; block += LogBlockSize)
            {
                int end = Math.Min(block + LogBlockSize, bytes.Length);
                int offset = block;
                while (end - offset >= LogHeaderSize)
                {
                    uint checksum = ReadUInt32(bytes, offset);
                    int length = bytes[offset + 4] | (bytes[offset + 5] << 8);
                    byte kind = bytes[offset + 6];
                    if (length == 0 && kind == 0 && checksum == 0) break;
                    if (kind < 1 || kind > 4 || length > end - offset - LogHeaderSize) throw Invalid();
                    int data = offset + LogHeaderSize;
                    uint crc = (~0U >> 8) ^ CrcTable[(~0U ^ kind) & 255];
                    if (Mask(ExtendCrc(crc, bytes, data, length)) != checksum) throw Invalid();
                    if (kind == 1)
                    {
                        if (joining) throw Invalid();
                        visit(new Reader(bytes, data, length));
                    }
                    else
                    {
                        if ((kind == 2 && joining) || (kind != 2 && !joining)) throw Invalid();
                        if (fragments.Length + length > MaxRecordSize) throw Invalid();
                        fragments.Write(bytes, data, length);
                        joining = kind != 4;
                        if (!joining)
                        {
                            visit(new Reader(fragments.GetBuffer(), 0, (int)fragments.Length));
                            fragments.SetLength(0);
                        }
                    }
                    offset = data + length;
                }
                for (; offset < end; offset++)
                    if (bytes[offset] != 0) throw Invalid();
            }
            if (joining) throw Invalid();
        }
    }

    private static byte[] Snappy(Reader compressed, int length)
    {
        var bytes = new byte[length];
        int written = 0;
        while (!compressed.AtEnd)
        {
            int tag = compressed.Byte();
            int kind = tag & 3;
            int count = tag >> 2;
            if (kind == 0)
            {
                uint literal = count < 60 ? (uint)count : compressed.LittleEndian(count - 59);
                if (literal >= length - written) throw Invalid();
                count = (int)literal + 1;
                compressed.CopyTo(bytes, written, count);
            }
            else
            {
                uint distance;
                if (kind == 1)
                {
                    distance = (uint)(((tag & 224) << 3) | compressed.Byte());
                    count = ((tag >> 2) & 7) + 4;
                }
                else
                {
                    distance = compressed.LittleEndian(kind == 2 ? 2 : 4);
                    count++;
                }
                if (distance == 0 || distance > written || count > length - written) throw Invalid();
                int source = written - (int)distance;
                for (int index = 0; index < count; index++) bytes[written + index] = bytes[source + index];
            }
            written += count;
        }
        if (written != length) throw Invalid();
        return bytes;
    }

    private static uint[] BuildCrcTable()
    {
        var table = new uint[256];
        for (uint index = 0; index < table.Length; index++)
        {
            uint value = index;
            for (int bit = 0; bit < 8; bit++)
                value = (value >> 1) ^ ((value & 1) == 0 ? 0 : 0x82f63b78U);
            table[index] = value;
        }
        return table;
    }

    private static uint ExtendCrc(uint crc, byte[] bytes, int offset, int length)
    {
        int end = offset + length;
        for (int index = offset; index < end; index++)
            crc = (crc >> 8) ^ CrcTable[(crc ^ bytes[index]) & 255];
        return crc;
    }

    private static uint Mask(uint incompleteCrc)
    {
        uint crc = ~incompleteCrc;
        return unchecked(((crc >> 15) | (crc << 17)) + 0xa282ead8U);
    }

    private static uint MaskedCrc(byte[] bytes, int offset, int length)
    {
        return Mask(ExtendCrc(~0U, bytes, offset, length));
    }

    private static uint ReadUInt32(byte[] bytes, int offset)
    {
        return (uint)bytes[offset] | ((uint)bytes[offset + 1] << 8)
            | ((uint)bytes[offset + 2] << 16) | ((uint)bytes[offset + 3] << 24);
    }

    private static ulong ReadUInt64(byte[] bytes, int offset)
    {
        return ReadUInt32(bytes, offset) | ((ulong)ReadUInt32(bytes, offset + 4) << 32);
    }

    private sealed class Reader
    {
        internal readonly byte[] Bytes;
        private readonly int end;
        internal int Offset { get; private set; }
        internal bool AtEnd { get { return Offset == end; } }

        internal Reader(byte[] bytes, int offset, int length)
        {
            Bytes = bytes;
            Offset = offset;
            end = offset + length;
        }

        internal void Require(int length)
        {
            if (length < 0 || length > end - Offset) throw Invalid();
        }

        internal void Skip(int length)
        {
            Require(length);
            Offset += length;
        }

        internal void CopyTo(byte[] destination, int offset, int length)
        {
            Require(length);
            Buffer.BlockCopy(Bytes, Offset, destination, offset, length);
            Offset += length;
        }

        internal string TakeText(int length)
        {
            Require(length);
            string result = Utf8.GetString(Bytes, Offset, length);
            Offset += length;
            return result;
        }

        internal byte Byte()
        {
            Require(1);
            return Bytes[Offset++];
        }

        internal uint UInt32()
        {
            Require(4);
            uint value = ReadUInt32(Bytes, Offset);
            Offset += 4;
            return value;
        }

        internal ulong UInt64()
        {
            Require(8);
            ulong value = ReadUInt64(Bytes, Offset);
            Offset += 8;
            return value;
        }

        internal uint LittleEndian(int length)
        {
            uint value = 0;
            for (int index = 0; index < length; index++)
                value |= (uint)Byte() << (index * 8);
            return value;
        }

        internal int Size()
        {
            ulong length = Varint(5);
            if (length > int.MaxValue) throw Invalid();
            return (int)length;
        }

        internal ulong Varint(int maximum)
        {
            ulong value = 0;
            for (int index = 0; index < maximum; index++)
            {
                byte current = Byte();
                if (index == 9 && current > 1) throw Invalid();
                value |= (ulong)(current & 127) << (index * 7);
                if (current < 128) return value;
            }
            throw Invalid();
        }
    }
}
