# Variforma Studio v2

Simulador y editor NC para torno de repulsado Variforma. Interfaz en español.

## Arranque

```bash
npm install
npm run dev
```

## Pruebas

```bash
npm run typecheck
npm test
npm run build
```

Los únicos programas precargados son los demos públicos `O9000_copa_demo_v2_4_1.NCD` y `O0010_dos_cabezas_EJEMPLO.NCD`.

## Punto fino

En PC el clic es 1:1 con el cursor. En el teléfono el toque coloca el punto donde se toca, sin desfase vertical, con imán de unos 20 px a extremos, medios y tramos. Al arrastrar, una pastilla muestra X/Z encima del dedo y el punto sigue el contacto.

## Plano y Offsets F2

El plano de mandril o rin se carga solo en el navegador. No se sube a ningún servidor. La calibración, el origen, el radio de nariz y los offsets F2 se guardan en `localStorage`. Si la imagen no cabe en la cuota, se conserva la calibración y el plano dura solo esa sesión.

El asistente de 3 pasos guía la carga de una imagen o de un DXF 2D, la escala con lupa y la base `Z=0` con el centro `X=0`. La vista **Plano claro (CAD)** dibuja la lámina en blanco, con regla de Z cada 20 mm, línea morada de base y pasadas a color. **Guardar imagen PNG** descarga esa lámina.

**Alinear con 3 puntos (Plano ↔ Trayectoria)** es la opción recomendada: se marcan 3 esquinas o referencias en la imagen del plano (pines 1 rojo, 2 verde, 3 azul, con lupa táctil) y los mismos 3 puntos sobre la trayectoria simulada (con imán a esquinas y mini-referencia del plano). La app calcula escala, giro, volteo y posición (similitud 2D, Umeyama) y muestra el error RMS en mm y el giro detectado. La opción «Mantener plano horizontal (0°)» evita el giro. Los puntos quedan guardados en localStorage para reajustar sin empezar de cero.

El `dist/` compilado usa rutas relativas (`base: "./"`) para Grok Build y para subrutas de GitHub Pages.

## Generador NC desde plano

El perfil se traza en el navegador o se carga un perfil demo genérico. El generador emite un `.NCD` de 4 pasadas con centro de nariz, arcos tangentes y numeración N. Revise el programa en el simulador y haga una prueba en vacío antes de una pieza real.

# GitHub Pages: se publica dist/ mediante .github/workflows/pages.yml en cada push a main.
