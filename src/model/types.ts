// The library as the plugin sees it: every group, scene, studio and "– all" filter in Stash.

export interface Picture {
  icon: string; // a Font Awesome solid icon name (faStar), an emoji, SVG code (<svg …>) or an uploaded image (data:image/…)
  colour: string; // #rrggbb
}

/** What a group stores itself. A part that is null comes from its main group (pictureOf). */
export interface OwnPicture {
  icon: string | null;
  colour: string | null;
  shade?: boolean; // the colour is a shade of the main group's, made when it was picked
}

/** A main group that a group is in, with the text Stash keeps for that link. */
export interface Parent {
  id: string;
  description: string;
}

export interface Group {
  id: string;
  name: string; // sub-groups: "Main/Sub"
  description: string;
  parentId: string | null; // the one the plugin shows it under (mainParent)
  parents: Parent[]; // all of them: Stash allows several
  subIds: string[];
  picture: OwnPicture | null; // custom fields gm_icon / gm_colour / gm_shade
  coverKey: string | null; // custom field gm_cover: what the plugin last drew the cover from, or CUSTOM_COVER
  coverHash: string | null; // custom field gm_cover_hash: the cover the plugin drew (imageHash)
  hasCover: boolean; // false while Stash shows its default picture
  coverUrl: string | null;
}

export interface Scene {
  id: string;
  title: string;
  file: string; // basename, shown when the title is empty
  studioId: string | null;
  groupIds: string[];
  /** group -> the scene's number in it, only where it has one */
  indexes?: Record<string, number>;
  /** how many files it has, when more than one */
  files?: number;
}

export interface Studio {
  id: string;
  name: string;
}

export interface SavedFilter {
  id: string;
  name: string;
  groupId: string | null;
  own: boolean; // made by the plugin, and not changed into something else since
}

export interface Library {
  groups: Record<string, Group>;
  scenes: Record<string, Scene>;
  studios: Record<string, Studio>;
  filters: SavedFilter[]; // every " – all" filter, the user's own too
  /** the filters the plugin made, undefined = not written down yet */
  filterIds?: string[];
}
