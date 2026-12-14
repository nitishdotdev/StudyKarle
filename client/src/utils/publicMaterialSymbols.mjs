// Keep this list synchronized with the public WOFF2 subset. Unknown names deliberately use the full local font.
export const publicSymbolNames = Object.freeze(["arrow_forward","assignment","calendar_month","close","code","description","download","folder_open","menu","menu_book","person","person_add","photo_camera","search","star","star_border","travel_explore","verified_user","work"]);
const included = new Set(publicSymbolNames);

export function materialSymbolClass(name) {
  return included.has(name) ? "material-symbols-outlined material-symbols-public" : "material-symbols-outlined";
}
