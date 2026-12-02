/** Chat reminders are ephemeral, independently of whether a preview is available. */
export function isTransientSocialNotification(app?: string, aumid?: string): boolean {
  const name = (app ?? '').trim().toLowerCase()
  const id = (aumid ?? '').trim().toLowerCase()
  return ['qq', '微信', 'wechat', 'weixin'].includes(name)
    || ['flowisle.social.qq', 'flowisle.social.wechat'].includes(id)
}

/**
 * Windows 截图工具（Snipping Tool / Microsoft.ScreenSketch）在截图后会发一条纯文字系统通知
 * “Screenshot copied to clipboard / 屏幕截图已复制到剪贴板”，与 FlowIsle 自带的带缩略图
 * 截图收集提示重复且缺少预览图，镜像层自动跳过该冗余通知。
 */
export function isRedundantScreenshotToast(app?: string, aumid?: string, title?: string, body?: string): boolean {
  const name = (app ?? '').trim().toLowerCase()
  const id = (aumid ?? '').trim().toLowerCase()
  const isSnippingApp = id.includes('screensketch')
    || name.includes('snipping tool')
    || name.includes('截图工具')
    || name.includes('截图和草图')
  if (!isSnippingApp) return false
  const text = `${title ?? ''} ${body ?? ''}`.toLowerCase()
  return text.includes('screenshot')
    || text.includes('clipboard')
    || text.includes('剪贴板')
    || text.includes('屏幕截图')
    || text.includes('截图')
}
