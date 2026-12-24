declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
    tuckWifi?: boolean;
  }
}
export const native = !!window.ReactNativeWebView;
export function post(payload: object) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(payload));
}
window.addEventListener("wifi", (ev) => {
  window.tuckWifi = (ev as CustomEvent<boolean>).detail;
});
