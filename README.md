# Campo Lab · Simulador electrostático

**Integrantes:** Bedolla Maraver Yoryeth, Rodríguez moreno Bruno, González Juárez Rodrigo Eduardo.
**Grupo:** 2CM3

Campo Lab es una aplicación web en español para analizar cargas eléctricas puntuales fijas en el vacío. Calcula la fuerza de Coulomb sobre una carga elegida y el campo total y potencial en puntos de medición. Funciona en 1D y 2D.

## Inicio rápido

1. Descomprime la carpeta.
2. Abre `dist/index.html` en un navegador moderno como Chrome, Firefox, Edge o Safari.
3. Elige un escenario o modifica el dipolo de inicio.

La aplicación funciona sin conexión y no requiere instalar paquetes. Está escrita en HTML, CSS y JavaScript, con Canvas 2D para el plano. El simulador no carga librerías externas.

## Ejemplo de uso

1. Selecciona **02 Fuerzas**. Verás tres cargas en 2D y se seleccionará q₁.
2. Comprueba el resultado para q₁. Sus componentes son Fₓ = −0.013485 N y Fᵧ = 0.01798 N. La fuerza neta tiene una magnitud de 0.022475 N y un ángulo de 126.87° desde +x.
3. En **Cargas**, edita el valor con signo o las coordenadas y pulsa **Aplicar cambios**. También puedes mover una carga arrastrándola en el plano.
4. Abre **Campo** para leer Eₓ, Eᵧ, |E|, dirección y potencial de los puntos. Usa **Aplicar** para confirmar coordenadas o **Ubicar** y haz clic en el plano. Puedes añadir más puntos.
5. Activa o desactiva las capas y usa **CSV** para descargar el sistema y sus resultados.

| Escenario      | Datos de referencia                                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **01 Recta**   | q₁ = +2 µC en −1 m, q₂ = −3 µC en 1 m. Fuerza sobre q₁ de 0.013485 N hacia +x.                                                                                       |
| **02 Fuerzas** | q₁ = +2 µC en (0, 0) m, q₂ = +3 µC en (2, 0) m, q₃ = −4 µC en (0, 2) m. Fuerza neta sobre q₁ de 0.022475 N a 126.87°.                                                |
| **03 Campo**   | q₁ = +2 µC en (−1, 0) m, q₂ = −2 µC en (1, 0) m, q₃ = +1 µC en (0, −2) m. En (0, 0), (0, 1) y (0, 2) m, `\|E\|` ≈ 36030.17, 12752.96 y 3265.07 N/C, respectivamente. |

## Modelo y unidades

- Posiciones y distancias en metros. Para las cargas puedes elegir nC, µC, mC o C. El motor convierte a coulombs.
- Se usa `k = 8.99e9 N·m²/C²`. La fuerza se obtiene al multiplicar la carga seleccionada por el campo creado por las demás cargas en su posición. El campo se suma por componentes y el potencial se suma como escalar, con cero en el infinito.
- En 1D se usa el eje x. Los ángulos 2D se miden desde +x en sentido antihorario. Los vectores nulos carecen de dirección.
- El programa impide las cargas coincidentes y señala el campo singular sobre cualquier carga. El cálculo excluye la fuerza propia. Las capas de flechas usan una escala visual y el mapa de intensidad es logarítmico y relativo. Usa el panel Resultados o el CSV para los valores numéricos.

## Código y verificación

- `dist/index.html` y `dist/estilos.css` contienen la interfaz.
- `dist/app.js` gestiona la interacción, la validación de entrada y la exportación.
- `dist/fisica.js` implementa Coulomb, la superposición y el potencial.
- `dist/plano.js` dibuja y opera el plano interactivo.
- `tests/fisica.test.cjs` contiene las pruebas automatizadas del modelo. Para ejecutarlas, instala Node.js 18 o superior y corre `node --test tests/fisica.test.cjs` desde la carpeta del proyecto.

Se usó OpenAI Codex como apoyo para desarrollar y revisar el código, preparar pruebas y redactar la documentación. PhET **Cargas y campos** se consultó como referencia de interacción y visualización.
