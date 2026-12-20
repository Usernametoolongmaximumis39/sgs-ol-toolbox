export const revision = 'b1f22e53bce025d2e259533c48f07c5671609f4a';
export const root = 'https://raw.githubusercontent.com/dafeiyu-6668/sgs-golden-cards/' + revision + '/1.0.0/';
const asset = (name, bytes, sha256) => ({ url: root + name, bytes, sha256 });

export const regularIndex = asset('regular.atlas', 28143, 'ca9f393d449eaa543e97ac2b29c5b6c073fb9591dd3c1195c3ac25aae36522fe');
export const extendedIndex = asset('card.atlas', 45959, 'c758f9cb4826dc4f88c3773a942fb46d12e0fe3b16d84ba44e3a881f03dd41b9');
export const regularPreview = asset('regular.webp', 2142, 'e542d41e2424d6ed51b8007fd9180db1ae8d1226c47b2305d5c2931b411f5e24');
export const extendedPreview = asset('extended.webp', 2488, 'd1a0487e65eb2997efa06694b6db5cb140fd1d05faac97a56b55616254deef3b');
export const backAsset = asset('back.webp', 19348, '91806714905f53ba176bfc5d423dc4108f7b3e00c8679c300b9037f9028b5929');
export const pages = [
  asset('cards.png', 6819839, 'f1b12bacf185bb927d5e9d09733d3d389493faa99d87e772a7fa50dd635385a0'),
  asset('cards1.png', 6659494, '057142620ccddfa72f0db1640fb9d7db8592d4818d4c6747ad65c11be4683724'),
  asset('cards2.png', 6815849, '8248f7e9bc286a660ed04cb0f839121ee83dfcb4aa7be67dadc213bc5fba1a0c'),
  asset('cards3.png', 6676342, '1376d73142b4d70b78bc6e84c6a75f2abc3ec9219c90d8a51810b5ff77f52aba'),
  asset('cards4.png', 6795495, '145a40a22a03f6eba15597076b8bc043e07b1b1b1b46b9f3697c3d5f281cceed'),
  asset('cards5.png', 7760630, 'c4a2700329edfa6f860960359b3b8c0764b6b288ed9f1ca52d511d5e98fe68cb'),
  asset('cards6.png', 7811473, 'b6b0f0d4758e57c4a30bf8f7829367f669ff2c91e147d3ac3200e2b8c6ffb2a3'),
  asset('cards7.png', 7600347, 'a300fb395cdf120e2df9b61327693c5918a9b7999671522b71196e49527f01e6'),
];
