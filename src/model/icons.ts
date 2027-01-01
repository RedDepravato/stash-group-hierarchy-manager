// The icons to choose from for a group: the user's own SVGs, then the built-in ones that aren't turned off.

export interface OwnIcon {
  /** the file's name, without .svg */
  name: string;
  svg: string;
}
/** Kept in Stash's UI settings (groupManagerIcons). */
export interface IconList {
  own: OwnIcon[];
  /** built-in icons that are turned off */
  off: string[];
}
export const NO_ICONS: IconList = { own: [], off: [] };

export interface Choice {
  /** what a group keeps: a Font Awesome name or SVG code */
  icon: string;
  label: string;
}

/** Font Awesome solid, which Stash has. Generic only: this list is public. */
export const BUILT_IN: Choice[] = (
  [
    ["faLayerGroup", "Layers"], ["faStar", "Star"], ["faHeart", "Heart"], ["faFire", "Fire"], ["faBolt", "Bolt"], ["faCrown", "Crown"], ["faGem", "Gem"],
    ["faVenus", "Female"], ["faMars", "Male"], ["faVenusMars", "Straight"], ["faVenusDouble", "Lesbian"], ["faMarsDouble", "Gay"], ["faTransgender", "Trans"],
    ["faRainbow", "Rainbow"], ["faPerson", "Man"], ["faPersonDress", "Woman"], ["faUserGroup", "Couple"], ["faUsers", "Group"], ["faUserSecret", "Stranger"],
    ["faFaceKissWinkHeart", "Kiss"], ["faFaceGrinTongueWink", "Tongue"], ["faPepperHot", "Spicy"], ["faEye", "Eye"], ["faMask", "Mask"],
    ["faHandcuffs", "Handcuffs"], ["faLock", "Lock"], ["faKey", "Key"], ["faLink", "Chain"], ["faFeather", "Feather"], ["faWandMagic", "Toys"], ["faWandMagicSparkles", "Magic"],
    ["faMasksTheater", "Roleplay"], ["faUserNurse", "Nurse"], ["faUserTie", "Boss"], ["faUserGraduate", "Student"], ["faHatCowboy", "Cowboy"],
    ["faGlasses", "Glasses"], ["faShoePrints", "Feet"], ["faSocks", "Socks"], ["faShirt", "Shirt"], ["faRing", "Ring"],
    ["faBed", "Bed"], ["faCouch", "Couch"], ["faShower", "Shower"], ["faBath", "Bath"], ["faHotTubPerson", "Hot tub"], ["faSpa", "Massage"], ["faPersonSwimming", "Pool"],
    ["faUmbrellaBeach", "Beach"], ["faMountain", "Mountain"], ["faTree", "Tree"], ["faSun", "Sun"], ["faMoon", "Moon"], ["faCar", "Car"], ["faPlane", "Plane"],
    ["faDumbbell", "Gym"], ["faPersonRunning", "Running"], ["faChampagneGlasses", "Party"], ["faGamepad", "Games"],
    ["faMusic", "Music"], ["faHeadphones", "Headphones"], ["faMicrophone", "Microphone"], ["faVideo", "Video"], ["faCamera", "Camera"], ["faImages", "Photos"], ["faFilm", "Film"], ["faVrCardboard", "VR"],
  ] as const
).map(([icon, label]) => ({ icon, label }));

/** What a group can choose from. `kept`: the icons it has (or its main group's), which stay after they are turned off or deleted. */
export function iconChoices(list: IconList, kept: string[] = []): Choice[] {
  const shown = [...list.own.map((o) => ({ icon: o.svg, label: o.name })), ...BUILT_IN.filter((b) => !list.off.includes(b.icon) || kept.includes(b.icon))];
  const gone = [...new Set(kept)].filter((k) => !shown.some((s) => s.icon === k));
  return [...gone.map((icon) => ({ icon, label: "Current icon" })), ...shown];
}

/** Adds uploaded icons, one that is there already only once. */
export const addIcons = (list: IconList, more: OwnIcon[]): IconList => {
  const own = [...list.own];
  for (const m of more) if (!own.some((o) => o.svg === m.svg)) own.push(m);
  return { ...list, own };
};
export const removeIcon = (list: IconList, svg: string): IconList => ({ ...list, own: list.own.filter((o) => o.svg !== svg) });
export const toggleIcon = (list: IconList, icon: string): IconList => ({ ...list, off: list.off.includes(icon) ? list.off.filter((x) => x !== icon) : [...list.off, icon] });
