# Fluxo de trabalho

## Branches

- `dev` — branch de desenvolvimento e branch padrão. Cada issue sai de `dev` num branch `item/<número>-slug` e volta para `dev` por um único PR (squash), com o CI verde.
- `main` — produção. Só recebe a `dev` por PR com o método "Merge" (nunca squash), quando o dono publica ([Revisão e publicação semanal](../operacao/revisao-semanal.md)). Ninguém faz commit direto em `main`.

## Planejamento

O trabalho está nas issues deste repositório. Não há sprints: o loop pega as issues com `liberada` pela fila descrita no `AGENTS.md` ("Backlog"). Os marcos servem só para acompanhar: `1.0`, `Atualizações · Funcionalidades`, `Atualizações · Polimento` e `Manutenção · Dívida técnica`.
