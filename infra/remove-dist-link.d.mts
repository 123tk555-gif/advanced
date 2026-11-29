/** web/dist が近道なら消す。本物のフォルダなら消さない(remove-dist-link.mjs) */
export function removeDistLink(webDir: string): "removed" | "not-a-link" | "absent";
