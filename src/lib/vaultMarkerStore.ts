/** The app's vault marker store: AsyncStorage and this session's network (see vaultMarkerStoreCore.ts). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getKnownKleverNetwork } from './klever';
import { createVaultMarkerStore } from './vaultMarkerStoreCore';

const store = createVaultMarkerStore({ storage: AsyncStorage, network: getKnownKleverNetwork });

export const vaultMarkersReady = store.ready;
export const loadSeen = store.loadSeen;
export const storeSeen = store.storeSeen;
