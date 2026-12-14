const KEY = 'bf_theme';
/**
 * Light "shop floor" theme is the default: barbers glance at the screen between cuts, often in a
 * bright room. A dark variant is a per-device convenience. Runs before paint so it never flashes.
 */
export const themeInitScript = `(function(){try{if(localStorage.getItem('${KEY}')==='dark'){document.documentElement.dataset.theme='dark';}}catch(e){}})();`;
