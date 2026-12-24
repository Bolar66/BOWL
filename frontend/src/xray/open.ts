export const XRAY_EVENT = 'bowl:xray';
export const openXRay = () => window.dispatchEvent(new Event(XRAY_EVENT));
