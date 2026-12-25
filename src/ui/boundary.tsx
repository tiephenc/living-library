import { Component, type ReactNode } from "react";

/** Dernier filet : une erreur d'affichage laisse une page lisible. Les données, elles, restent sur l'appareil. */
export class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  override componentDidCatch(error: Error) { console.error(error); }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="splash" role="alert">
        <h1>Cette page s’est mal ouverte</h1>
        <p className="aside">Tout ce que vous avez enregistré est toujours là, sur cet appareil.</p>
        <button type="button" className="button" onClick={() => { location.hash = "#/accueil"; location.reload(); }}>Rouvrir l’application</button>
        <small>{this.state.error.message}</small>
      </div>
    );
  }
}
