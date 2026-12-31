// RN-GRA-01 (issue 1318): os padrões de graduação do catálogo, os mesmos das migrações (V20 e V164). Fonte única do MSW.
import type { CatalogLevel } from "@/features/platform/usePlatformCatalog";

const WHITE = "#FFFFFF";
const GRAY = "#808080";
const YELLOW = "#FFD700";
const ORANGE = "#FF8C00";
const GREEN = "#228B22";
const BLUE = "#0000CD";
const LIGHT_BLUE = "#87CEEB";
const DARK_BLUE = "#00008B";
const PURPLE = "#800080";
const BROWN = "#8B4513";
const BLACK = "#000000";
const RED = "#DC143C";

// Infantil é o nível com idade máxima.
const belt = (name: string, color: string, secondaryColor: string | null = null, maxDegree = 0, minAge: number | null = null, maxAge: number | null = null): CatalogLevel => (
  { name, color, secondaryColor, maxDegree, minAge, maxAge, kids: maxAge !== null }
);

const DEFAULTS: Record<string, CatalogLevel[]> = {
  "Jiu-Jitsu": [
    belt("Cinza e Branca", GRAY, WHITE, 4, 4, 15),
    belt("Cinza", GRAY, null, 4, 4, 15),
    belt("Cinza e Preta", GRAY, BLACK, 4, 4, 15),
    belt("Amarela e Branca", YELLOW, WHITE, 4, 7, 15),
    belt("Amarela", YELLOW, null, 4, 7, 15),
    belt("Amarela e Preta", YELLOW, BLACK, 4, 7, 15),
    belt("Laranja e Branca", ORANGE, WHITE, 4, 10, 15),
    belt("Laranja", ORANGE, null, 4, 10, 15),
    belt("Laranja e Preta", ORANGE, BLACK, 4, 10, 15),
    belt("Verde e Branca", GREEN, WHITE, 4, 13, 15),
    belt("Verde", GREEN, null, 4, 13, 15),
    belt("Verde e Preta", GREEN, BLACK, 4, 13, 15),
    belt("Branca", WHITE, null, 4, 16),
    belt("Azul", BLUE, null, 4, 16),
    belt("Roxa", PURPLE, null, 4, 16),
    belt("Marrom", BROWN, null, 4, 18),
    belt("Preta", BLACK, null, 6, 19),
    belt("Vermelha e preta", RED, BLACK, 0, 49),
    belt("Vermelha e branca", RED, WHITE, 0, 56),
    belt("Vermelha", RED, null, 0, 66),
  ],
  Judô: [
    belt("Branca", WHITE),
    belt("Branca e cinza", WHITE, GRAY, 0, 4),
    belt("Cinza", GRAY, null, 0, 5),
    belt("Cinza e azul", GRAY, BLUE, 0, 6),
    belt("Azul", BLUE, null, 0, 7),
    belt("Azul e amarela", BLUE, YELLOW, 0, 8),
    belt("Amarela", YELLOW, null, 0, 9),
    belt("Amarela e laranja", YELLOW, ORANGE, 0, 10),
    belt("Laranja", ORANGE, null, 0, 11),
    belt("Verde", GREEN, null, 0, 12),
    belt("Roxa", PURPLE, null, 0, 13),
    belt("Marrom", BROWN, null, 0, 14),
    belt("Preta", BLACK, null, 5, 16),
    belt("Vermelha e branca", RED, WHITE, 0, 44),
    belt("Vermelha", RED, null, 0, 66),
  ],
  Karatê: [
    belt("Branca", WHITE),
    belt("Amarela", YELLOW),
    belt("Vermelha", RED),
    belt("Laranja", ORANGE),
    belt("Verde", GREEN),
    belt("Roxa", PURPLE),
    belt("Marrom", BROWN),
    belt("Preta", BLACK, null, 10, 12),
  ],
  Taekwondo: [
    belt("Branca", WHITE),
    belt("Branca ponta amarela", WHITE, YELLOW),
    belt("Amarela", YELLOW),
    belt("Amarela ponta verde", YELLOW, GREEN),
    belt("Verde", GREEN),
    belt("Verde ponta azul", GREEN, BLUE),
    belt("Azul", BLUE),
    belt("Azul ponta vermelha", BLUE, RED),
    belt("Vermelha", RED),
    belt("Vermelha ponta preta", RED, BLACK),
    belt("Poom", RED, BLACK, 4, null, 14),
    belt("Preta", BLACK, null, 9, 15),
  ],
  "Muay Thai": [
    belt("Branca", WHITE),
    belt("Branca ponta vermelha", WHITE, RED),
    belt("Vermelha", RED),
    belt("Vermelha ponta azul-clara", RED, LIGHT_BLUE),
    belt("Azul-clara", LIGHT_BLUE),
    belt("Azul-clara ponta azul-escura", LIGHT_BLUE, DARK_BLUE),
    belt("Azul-escura", DARK_BLUE),
    belt("Azul-escura ponta preta", DARK_BLUE, BLACK),
    belt("Preta", BLACK),
    belt("Preta ponta branca", BLACK, WHITE),
    belt("Preta ponta branca e vermelha", BLACK, RED),
  ],
  Kickboxing: [
    belt("Branca", WHITE),
    belt("Amarela", YELLOW),
    belt("Laranja", ORANGE),
    belt("Verde", GREEN),
    belt("Azul", BLUE),
    belt("Marrom", BROWN),
    belt("Preta", BLACK, null, 10, 16),
  ],
  Capoeira: [
    belt("Batizado infantil", GRAY, GREEN, 0, null, 14),
    belt("Graduado infantil", GRAY, YELLOW, 0, null, 14),
    belt("Adaptado infantil", GRAY, BLUE, 0, null, 14),
    belt("Intermediário infantil", GREEN, YELLOW, 0, null, 14),
    belt("Avançado infantil", GREEN, BLUE, 0, null, 14),
    belt("Estagiário infantil", YELLOW, BLUE, 0, null, 14),
    belt("Batizado", GREEN, null, 0, 15),
    belt("Graduado", YELLOW, null, 0, 15),
    belt("Adaptado", BLUE, null, 0, 15),
    belt("Intermediário", GREEN, YELLOW, 0, 15),
    belt("Avançado", GREEN, BLUE, 0, 15),
    belt("Estagiário", YELLOW, BLUE, 0, 15),
    belt("Formado", GREEN, YELLOW, 0, 18),
    belt("Monitor", GREEN, WHITE, 0, 20),
    belt("Instrutor", YELLOW, WHITE, 0, 25),
    belt("Contramestre", BLUE, WHITE, 0, 30),
    belt("Mestre", WHITE, null, 0, 35),
  ],
  "Luta Livre": [
    belt("Branca", WHITE, null, 4),
    belt("Amarela", YELLOW, null, 4),
    belt("Laranja", ORANGE, null, 4),
    belt("Azul", BLUE, null, 4),
    belt("Roxa", PURPLE, null, 4),
    belt("Marrom", BROWN, null, 4),
    belt("Preta", BLACK, null, 10),
  ],
  "Krav Magá": [
    belt("Branca", WHITE),
    belt("Amarela", YELLOW),
    belt("Laranja", ORANGE),
    belt("Verde", GREEN),
    belt("Azul", BLUE),
    belt("Marrom", BROWN),
    belt("Preta", BLACK, null, 5),
    belt("Vermelha e branca", RED, WHITE),
    belt("Vermelha", RED),
  ],
};

/** Cópia do padrão da modalidade; vazio quando ela não tem padrão (Boxe, Kung Fu, MMA, Wrestling e Defesa pessoal). */
export const defaultLevels = (modality: string): CatalogLevel[] => (DEFAULTS[modality] ?? []).map((l) => ({ ...l }));
