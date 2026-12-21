import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import { SERVER_URL } from '../config';

export function useSocket(token: string | null) {
  // Socket luodaan ilman yhteyttä; yhdistäminen ja katkaisu tehdään efektissä
  const socket = useMemo(
    () => (token ? io(SERVER_URL || undefined, { auth: { token }, autoConnect: false }) : null),
    [token]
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
