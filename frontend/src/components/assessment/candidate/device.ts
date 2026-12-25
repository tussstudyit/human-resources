/** Why this browser cannot hold a monitored test, or '' when it can. */
export function unsuitable(): string {
  const agent = navigator as Navigator & {
    userAgentData?: { mobile: boolean; brands: { brand: string }[] };
  };
  const data = agent.userAgentData;
  if (data?.mobile || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent))
    return 'Bài thi cần làm trên máy tính, không làm được trên điện thoại hoặc máy tính bảng.';
  const chromium = data
    ? data.brands.some((b) => b.brand === 'Chromium')
    : /Chrome\/|Edg\//.test(navigator.userAgent);
  if (!chromium || !document.fullscreenEnabled)
    return 'Hãy mở liên kết này bằng Chrome hoặc Edge bản mới trên máy tính.';
  return '';
}
type WideScreen = Screen & EventTarget & { isExtended?: boolean };
/** Undefined when the browser cannot tell. */
export const secondScreen = () => (window.screen as WideScreen).isExtended;
