export const SIDEBAR_STORAGE_KEY = "lh:sidebar-open";

export const SIDEBAR_AUTOCLOSE = 928;

export const SIDEBAR_CLOSED_ATTR = "data-lh-sidebar";

export function sidebarStoredOpen(stored: string | null): boolean {
	return stored === null || stored === "1";
}

export const SIDEBAR_BOOT_SCRIPT = `(function(){try{var s=localStorage.getItem(${JSON.stringify(SIDEBAR_STORAGE_KEY)});var n=navigator.userAgent.indexOf("Electron")!==-1&&window.innerWidth<${SIDEBAR_AUTOCLOSE};if((s!==null&&s!=="1")||n)document.documentElement.setAttribute(${JSON.stringify(SIDEBAR_CLOSED_ATTR)},"closed")}catch(e){}})()`;
