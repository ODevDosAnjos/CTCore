import type { ComponentType } from "react";
import type { Contexto } from "./contexto";
import { Contato } from "./Contato";
import { ConferirRecibo } from "./ConferirRecibo";
import { Funcionalidades } from "./Funcionalidades";
import { Inicio } from "./Inicio";
import { NaoEncontrada } from "./NaoEncontrada";
import { Precos } from "./Precos";
import { Privacidade } from "./Privacidade";
import { Termos } from "./Termos";

export type Pagina = { slug: string; chave: string; Componente: ComponentType<{ ctx: Contexto }> };

// RN-SIT-01/02: só o site da plataforma, sete páginas. Academias (#169) e Demonstração (#170) entram aqui quando existirem.
export const paginas: Pagina[] = [
  { slug: "", chave: "inicio", Componente: Inicio },
  { slug: "funcionalidades", chave: "funcionalidades", Componente: Funcionalidades },
  { slug: "precos", chave: "precos", Componente: Precos },
  { slug: "contato", chave: "contato", Componente: Contato },
  { slug: "termos", chave: "termos", Componente: Termos },
  { slug: "privacidade", chave: "privacidade", Componente: Privacidade },
  { slug: "recibo", chave: "recibo", Componente: ConferirRecibo },
];

export const paginaNaoEncontrada: Pagina = { slug: "404", chave: "naoEncontrada", Componente: NaoEncontrada };
