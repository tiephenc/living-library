/**
 * Point d'extension pour une future synchronisation cloud (Supabase, Firebase…).
 * AUCUN adaptateur n'est livré : la synchronisation exige un projet externe,
 * une authentification et des règles d'accès. Voir README « Synchronisation ».
 *
 * Le modèle est déjà prêt : identifiants UUID, `updatedAt` sur chaque entité,
 * suppression douce des livres (`deletedAt`) et fusion testée dans `backup.ts`.
 */
import type { BackupData } from "../backup";

export interface SyncAdapter {
  readonly name: string;
  isConfigured(): boolean;
  /** Récupère l'état distant modifié depuis `since` (epoch ms). */
  pull(since: number): Promise<BackupData>;
  /** Envoie les entités locales modifiées. */
  push(changes: BackupData): Promise<void>;
}
