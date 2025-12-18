# Regicide

Juego de cartas estilo Regicide. Este repositorio contiene la versión local del juego.

## Reglas relevantes añadidas

- Ases (A) como mascotas:
  - Los `A` se consideran mascotas y pueden jugarse junto con otra carta de la mano en la misma jugada.
  - Los valores de las cartas se suman y ese valor combinado se usa para ejecutar los efectos de los palos de las cartas jugadas.
  - Si ambas cartas son del mismo palo, el efecto de ese palo se aplica sólo una vez (no se duplica).
  - Si hay un comodín (`🃏`) en la jugada, éste anula la inmunidad del enemigo al palo.

- Comodines (`🃏`):
  - Jugar un comodín solo: descartas toda tu mano, el comodín se consume y robas hasta completar tu mano desde el mazo de taberna.
  - Jugar un comodín junto a otra carta: el comodín anula inmunidades del enemigo y la carta principal aplica su efecto normalmente.

## Notas de implementación

- La lógica para manejar Ases combinados y la actualización del modal de reglas se implementó en `script.js` e `index.html`.
- Los efectos de palo usan el valor combinado cuando se juega un `A` junto a otra carta; los palos duplicados se ejecutan una sola vez.

"""
Hecho por el desarrollador.
"""
