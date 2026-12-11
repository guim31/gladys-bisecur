# Hörmann BiSecur

Siga y controle sus puertas de garaje y portones Hörmann desde Gladys, con la
pasarela [BiSecur](https://www.hormann.es/), **en local**: la integración
habla directamente con la pasarela en su red, sin la nube de Hörmann.

> Desarrollada sin el hardware: sus comentarios son bienvenidos. La
> integración sigue el protocolo de la pasarela documentado por la comunidad
> (pysecur3, bisdk, halacs/BiSecur), y se prueba con una pasarela simulada y
> tramas capturadas en pasarelas reales.

## Qué obtiene

Un dispositivo por puerta (un «grupo» de la aplicación BiSecur), con:

- **Puerta**: sensor de apertura, abierta o cerrada (detenida a medio camino o
  en movimiento cuenta como abierta);
- **Estado de la puerta**: abierta, cerrada, abriéndose, cerrándose, detenida
  a medio camino (con su posición), fallo del motor, sin información de
  estado, pasarela inaccesible;
- botones **Abrir**, **Cerrar**, **Detener** e **Impulso**, y además **Luz**,
  **Apertura parcial** o **Apertura peatonal** si la puerta tiene esos canales
  en la pasarela.

La acompañan un disparador de escena, una acción de escena y un widget del
panel (Gladys 5.1 o posterior).

## Configuración

1. Instale la integración: **Integraciones → Instalar desde GitHub**,
   dirección `https://github.com/guim31/gladys-bisecur`.
2. **Dirección de la pasarela**: su dirección IP (asígnele una dirección fija
   en su router).
3. **Dirección MAC de la pasarela**: opcional. Si la deja vacía, la
   integración la lee en las respuestas de la pasarela; si la pasarela no
   responde, introdúzcala (visible en su router y en la etiqueta).
4. **Usuario** y **contraseña** de un usuario de la pasarela, creado en la
   aplicación BiSecur (el usuario «admin» sirve; un usuario dedicado a Gladys
   es más limpio). La integración solo ve las puertas a las que ese usuario
   tiene acceso.
5. **Intervalo de actualización**: 15 segundos por defecto (5 a 3600).
   Mientras una puerta se mueve, y dos minutos después de un comando, las
   puertas se leen cada 3 segundos.
6. **Permitir comandos**: desactivado por defecto. Una puerta de garaje puede
   herir a alguien o dejarle entrar: actívelo solo si quiere que Gladys la
   controle.
7. En **Descubrimiento**, añada sus puertas a Gladys. Solo se leen las puertas
   añadidas.

Los nombres de las funciones siguen el ajuste **Idioma** (francés por
defecto) y se fijan al añadir una puerta.

## Comandos

La pasarela solo envía un **impulso**, como una pulsación en el mando: la
puerta abre, se detiene, cierra, se detiene. Para que **Abrir** nunca acabe
en un cierre, la integración lee la puerta justo antes de enviar, y:

- **Abrir** solo envía el impulso a una puerta cerrada (ya abierta o
  abriéndose: no se envía nada);
- **Cerrar** solo envía el impulso a una puerta abierta;
- **Detener** solo envía el impulso a una puerta en movimiento;
- con una puerta detenida a medio camino, sin información de estado o con un
  fallo, Abrir y Cerrar se rechazan: use **Impulso**, que siempre actúa como
  el mando;
- una puerta con canales «subir» y «bajar» propios los usa directamente.

Nunca se envía nada sin una acción explícita (botón, widget, acción de
escena), y nada mientras **Permitir comandos** esté desactivado.

## Acciones

- **Probar la conexión**: se conecta a la pasarela, muestra su dirección MAC y
  lista las puertas del usuario con su estado, y actualiza la pestaña
  Descubrimiento. Una contraseña rechazada o un usuario sin puertas aparece en
  rojo.

## Escenas

- Disparador **Puerta de garaje abierta demasiado tiempo**: se activa una vez
  por apertura cuando la puerta lleva abierta (o detenida a medio camino) 5,
  10, 15, 30 minutos, 1, 2 o 4 horas, el tiempo elegido. La escena puede leer
  el nombre de la puerta y los minutos. El tiempo cuenta desde la primera
  lectura en la que la integración ve la puerta abierta.
- Acción **Abrir, cerrar o detener una puerta de garaje**: las mismas reglas
  que los botones. Falla (y la escena continúa) cuando el comando se rechaza.

El estado de la puerta es también un estado de dispositivo normal: las escenas
«puerta cerrada» usan el sensor de apertura **Puerta**.

## Panel

Widget **Puerta de garaje**: el estado de una puerta y desde cuándo, su
posición, y botones **Abrir** / **Detener** / **Cerrar** con confirmación
cuando los comandos están permitidos. Unos ajustes ocultan la posición o los
botones.

## Límites

- La pasarela debe ser accesible desde Gladys (puerto TCP 4000). Nunca la
  exponga a Internet.
- Sin búsqueda automática: la pasarela se descubre por difusión UDP, que el
  contenedor aislado no ve. Introduzca su dirección.
- Las puertas emparejadas copiando un mando a menudo no dan su posición: el
  estado muestra «Sin información de estado» y solo se envía el impulso. Un
  emparejamiento a través de la pasarela («transmitir») da la posición.
- La pasarela tolera mal las solicitudes rápidas: la integración las espacia y
  mantiene una sola conexión.

## Solución de problemas

- **La pasarela no responde**: compruebe su dirección, introduzca su dirección
  MAC y compruebe que la aplicación BiSecur la ve en la misma red.
- **Nombre o contraseña rechazados**: compruebe el usuario en la aplicación
  BiSecur y vuelva a guardar la configuración (un rechazo nunca se reintenta
  en bucle).
- **Ninguna puerta**: dé al usuario acceso a las puertas en la aplicación
  BiSecur.
- Los registros de la integración indican cuándo la pasarela se desconecta o
  vuelve, y por qué se rechazó un comando.

Sin relación con Hörmann.
