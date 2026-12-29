// Only these fixed messages may cross the script/desktop bridge. Never forward
// a storage exception, account, device value or server response to the panel.
export const ACCESS_FAILURE = {
  storage: '无法读取本机标识，请检查存储权限',
  network: '未能连接核验服务',
  busy: '核验请求过多，请稍后再试',
  service: '核验服务暂不可用',
  receipt: '核验回执无效',
  bridge: '脚本核验通道异常',
  desktop: '微端核验通道异常，请检查底层更新',
  timeout: '核验响应超时',
};

export function accessFailure(message, fallback = ACCESS_FAILURE.network) {
  if (message === '账号设置响应超时' || message === '微端核验响应超时') return ACCESS_FAILURE.timeout;
  return Object.values(ACCESS_FAILURE).includes(message) ? message : fallback;
}
