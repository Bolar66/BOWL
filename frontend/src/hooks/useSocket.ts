import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { KpslClientEvents, UntypedEvents } from '../../../shared/socketEvents';

// Lähtevät viestit tyypitetty jaetuilla tyypeillä: väärä viestin nimi tai kenttä on käännösvirhe
export type KpslSocket = Socket<UntypedEvents, KpslClientEvents>;
import { SERVER_URL } from '../config';
import { currentToken } from '../context/authStorage';

export function useSocket(token: string | null) {
  // Socket luodaan ilman yhteyttä; yhdistäminen ja katkaisu tehdään efektissä. Tunniste luetaan
  // jokaisella yhdistyskerralla, joten sen uusiminen ei luo uutta socketia kesken pelin.
  const signedIn = !!token;
  const socket = useMemo<KpslSocket | null>(
    () => (signedIn ? io(SERVER_URL || undefined, { auth: (cb) => cb({ token: currentToken() }), autoConnect: false }) : null),
    [signedIn]
  );

  // Yhteyden tila luetaan suoraan socketista. Sama palvelinyhteys on usein jo auki sovelluksen
  // läsnäoloyhteydelle (Socket.IO jakaa sen), jolloin tämä socket voi yhdistyä heti luotaessa,
  // ennen kuin yksikään kuuntelija on paikallaan. Pelkkä 'connect'-tapahtuman kuuntelu jättäisi
  // silloin "Yhteys katkesi" -ilmoituksen näkyviin, vaikka yhteys toimii.
  const subscribe = useCallback((onChange: () => void) => {
    if (!socket) return () => {};
    socket.on('connect', onChange);
    socket.on('disconnect', onChange);
    return () => {
      socket.off('connect', onChange);
      socket.off('disconnect', onChange);
    };
  }, [socket]);
  const connected = useSyncExternalStore(subscribe, () => socket?.connected ?? false);

  useEffect(() => {
    if (!socket) return;
    if (!socket.connected) socket.connect();
    return () => { socket.disconnect(); };
  }, [socket]);

  return { socket, connected };
}
