import { DiscoverPage } from "../ui/discover";
import { useBookIdeas } from "./BookIdeas";

export default function Discover() {
  const { d, g } = useBookIdeas();
  return <DiscoverPage d={d} g={g} plant="monstera" freshTitle="Parutions récentes" empty={<p>Notez quelques livres déjà lus, ou ajoutez‑en à vos coups de cœur. Les idées de lecture partiront de là.</p>} />;
}
