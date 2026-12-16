# Música × fala — fixtures do portão de música

PCM16 mono 16 kHz. Provam `modules/voice/music_gate.rs`: música, cantada ou não, não vira fala do
usuário; fala por cima de música continua sendo fala.

| Arquivo | Fala do usuário? | O que prova |
|---|---|---|
| `refrao-yeah-en.wav` | não | refrão cantado "Yeah, oh" (o caso do "Yeah." no histórico) |
| `refrao-fr.wav` | não | voz cantada em francês: o portão não depende de idioma |
| `fala-sobre-musica.wav` | sim | `../fala-usuario-pt-br.wav` com `refrao-fr.wav` 10 dB abaixo |

## Créditos (CC BY)

Trechos de 4 s, convertidos para 16 kHz mono, das faixas do conjunto
[JamALT](https://huggingface.co/datasets/jamendolyrics/jam-alt) (licença declarada em `metadata.csv`):

- `refrao-yeah-en.wav`: Cortez, "Feel (Stripped)", 19,6–23,6 s.
  <https://www.jamendo.com/track/1481500/feel-stripped>. Licença CC BY.
- `refrao-fr.wav`: KPTN, "Le musée d'air contemporain", 23,3–27,3 s.
  <https://www.jamendo.com/track/1839762/le-musee-d-air-contemporain>. Licença CC BY.
