'use client';

import { io, type Socket } from 'socket.io-client';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '') ||
  'http://localhost:3000';

let socketInstance: Socket | null = null;
let activeToken: string | null = null;

export function getRealtimeSocket(token: string): Socket {
  if (socketInstance && activeToken === token) {
    return socketInstance;
  }

  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  activeToken = token;
  socketInstance = io(`${API_BASE_URL}/realtime`, {
    auth: { token },
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
  });

  return socketInstance;
}

export function disconnectRealtimeSocket(): void {
  activeToken = null;
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}