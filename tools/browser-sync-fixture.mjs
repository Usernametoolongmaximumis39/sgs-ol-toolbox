import { readFile } from 'node:fs/promises';

export async function openSyncAdmin(context, service) {
  const admin = await context.newPage();
  await admin.goto(service.adminUrl + '/admin/');
  await admin.getByLabel('管理员密码').fill((await readFile(service.adminFile, 'utf8')).trim());
  await admin.getByRole('button', { name: '登录', exact: true }).click();
  await admin.getByRole('heading', { name: '私有配对' }).waitFor();
  return admin;
}

export async function pairPrivateSync(host, admin, address) {
  await host.locator('[data-category=manage]').click();
  await host.getByRole('button', { name: '云同步', exact: true }).click();
  await host.getByText('更改私有服务器地址', { exact: true }).click();
  await host.getByLabel('私有服务器地址').fill(address);
  await host.getByRole('button', { name: '生成四位配对码', exact: true }).click();
  const pin = host.getByLabel('提交给管理员的四位码');
  try { await pin.waitFor({ timeout: 12000 }); }
  catch (error) {
    const notice = (await host.locator('.sync-settings [role=status]:visible').allTextContents()).join(' · ');
    throw new Error('生成四位码失败 · ' + (notice || '工具箱未返回提示'), { cause: error });
  }
  await admin.getByLabel('工具箱显示的四位数字').fill(await pin.inputValue());
  await admin.getByRole('button', { name: '生成加密凭据', exact: true }).click();
  const credential = admin.getByLabel('加密凭据', { exact: true });
  await credential.waitFor();
  await host.getByLabel('后台生成的加密凭据').fill(await credential.inputValue());
  await host.getByRole('button', { name: '同意并绑定私有服务器', exact: true }).click();
  await host.getByText('当前账号已绑定私有服务器', { exact: true }).waitFor();
  await host.locator('[data-category=info]').click();
}
