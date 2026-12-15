# Procedimento de incidente de segurança (RN-LGP-12)

Documento operacional, fora do código. A plataforma é operadora dos dados e cada organização é a controladora (`docs/especificacao/03-auditoria-e-lgpd.md`). A controladora precisa do aviso a tempo de comunicar a ANPD e os titulares, por isso o prazo abaixo é curto. O prazo é decisão de produto e entra na lista que o advogado confirma antes dos Termos.

## Quem avisa

O Dono da plataforma (`PLATFORM_OWNER`). Ele decide que o incidente está confirmado e é quem envia o aviso; o suporte da plataforma apoia a apuração, mas não avisa sozinho.

## Quem recebe

O Coordenador de cada organização afetada, no e-mail da conta, só das organizações cujos dados foram atingidos. Organização não afetada não recebe aviso.

## Em quanto tempo

Em até 24 horas depois de confirmar um incidente que envolve dado pessoal. A contagem começa na confirmação, não na suspeita.

## Passos

1. Conter: revogar a credencial ou o acesso envolvido, isolar o serviço afetado e preservar os registros (auditoria e logs) sem alterá-los.
2. Avaliar: descobrir quais organizações e quais tipos de dado foram atingidos, desde quando e se há indício de uso indevido.
3. Confirmar: o Dono da plataforma confirma que o incidente envolve dado pessoal; é aqui que as 24 horas começam.
4. Avisar: enviar a cada Coordenador afetado o que aconteceu, quais dados, quando, o que a plataforma já fez e o que a organização deve fazer.
5. Registrar: anotar linha do tempo, organizações avisadas, hora de cada aviso e as medidas tomadas; guardar com o restante da documentação operacional.
6. Corrigir e revisar: tratar a causa, avisar as organizações da conclusão e rever este procedimento.

Nenhum dado real de pessoa entra neste documento nem nos registros do incidente guardados no repositório.
