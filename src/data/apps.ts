/** Adresses des trois applications, publiées sous la même racine et ouvertes par le même compte. */
const ROOT = import.meta.env.BASE_URL.replace(/(cinema|music)\/$/, "");
export const APPS = { library: ROOT, cinema: `${ROOT}cinema/`, music: `${ROOT}music/` } as const;
