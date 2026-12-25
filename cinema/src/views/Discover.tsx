import { DiscoverPage } from "../../../src/ui/discover";
import { useTitleIdeas } from "./TitleIdeas";

export default function Discover() {
  const { d, g, keyed } = useTitleIdeas();
  return <DiscoverPage d={d} g={g} plant="palm" freshTitle="Sorties récentes" empty={<p>Notez quelques films ou séries déjà vus. Les idées partiront de là.</p>}
    note={keyed ? undefined : <p className="hint">Sans clé TMDB, les films proposés sont rares et souvent sans affiche. <a href="#/reglages?section=catalogue">Ajouter la clé gratuite</a></p>} />;
}
