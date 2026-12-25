import { DiscoverPage } from "../../../src/ui/discover";
import { favoriteGenres } from "../data/discover";
import { useAlbumIdeas } from "./AlbumIdeas";

export default function Discover() {
  const { d, g } = useAlbumIdeas(), and = (xs: string[]) => new Intl.ListFormat("fr", { type: "conjunction" }).format(xs);
  const artists = [...d.taste.people.values()].filter((p) => p.score > 0.3 && d.taste.loved.some((x) => x.like.medium === "album" && x.like.people.includes(p.label))).sort((a, b) => b.score - a.score).slice(0, 3).map((p) => p.label);
  const genres = favoriteGenres(d.taste).slice(0, 3).map((x) => x.label.toLowerCase());
  // Les noms de genres n'ont pas d'article sûr en français : ils sont donc cités à part.
  const summary = artists.length ? <><b>{and(artists)}</b>.{genres.length > 0 && <> Vos genres : <b>{and(genres)}</b>.</>}</> : undefined;
  return <DiscoverPage d={d} g={g} plant="bamboo" freshTitle="Parutions récentes" summary={summary} empty={<p>Notez quelques albums déjà écoutés, ou rangez vos vinyles. Les idées partiront de là.</p>} />;
}
