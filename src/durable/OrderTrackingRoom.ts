export interface TrackingTelemetry {
  orderId: string;
  lat: number | null;
  lng: number | null;
  heading?: number | null;
  speed?: number | null;
  etaMin: number;
  distanceKm: number;
  progress: number;
  status_badge?: string;
  otp_status?: string;
  updatedAt?: string;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export class OrderTrackingRoom implements DurableObject {
  private ctx: DurableObjectState;
  private latest: TrackingTelemetry | null = null;

  constructor(ctx: DurableObjectState, _env: unknown) {
    this.ctx = ctx;
  }

  private broadcast(payload: Record<string, unknown>): void {
    const msg = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(msg);
      } catch {
        // ignore closed sockets
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      const stored = this.latest || (await this.ctx.storage.get<TrackingTelemetry>('telemetry'));
      if (stored) {
        server.send(JSON.stringify({ type: 'location', ...stored }));
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname.endsWith('/location') && request.method === 'POST') {
      const body = (await request.json()) as {
        orderId: string;
        lat: number;
        lng: number;
        heading?: number | null;
        speed?: number | null;
        customerLat?: number | null;
        customerLng?: number | null;
        initialDistanceKm?: number;
      };

      const custLat = body.customerLat ?? 12.9718;
      const custLng = body.customerLng ?? 77.6412;
      const distanceKm = Number(haversineKm(body.lat, body.lng, custLat, custLng).toFixed(2));
      const etaMin = Math.max(1, Math.round((distanceKm / 24) * 60));
      const baseDist = body.initialDistanceKm && body.initialDistanceKm > 0 ? body.initialDistanceKm : 3.0;
      const progress = Number(Math.max(0.08, Math.min(0.96, 1 - distanceKm / baseDist)).toFixed(2));

      const telemetry: TrackingTelemetry = {
        orderId: body.orderId,
        lat: body.lat,
        lng: body.lng,
        heading: body.heading ?? null,
        speed: body.speed ?? null,
        etaMin,
        distanceKm,
        progress,
        updatedAt: new Date().toISOString()
      };

      this.latest = telemetry;
      await this.ctx.storage.put('telemetry', telemetry);
      this.broadcast({ type: 'location', ...telemetry });

      return Response.json({ ok: true, telemetry });
    }

    if (url.pathname.endsWith('/status') && request.method === 'POST') {
      const body = (await request.json()) as {
        orderId: string;
        status_badge: string;
        otp_status?: string;
        closeSockets?: boolean;
      };

      const prev = this.latest || (await this.ctx.storage.get<TrackingTelemetry>('telemetry'));
      if (body.status_badge === 'Delivered' && prev) {
        const locked: TrackingTelemetry = {
          ...prev,
          lat: null,
          lng: null,
          etaMin: 0,
          distanceKm: 0,
          progress: 1,
          status_badge: body.status_badge,
          otp_status: body.otp_status || 'Verified',
          updatedAt: new Date().toISOString()
        };
        this.latest = locked;
        await this.ctx.storage.put('telemetry', locked);
      }

      this.broadcast({
        type: 'status',
        orderId: body.orderId,
        status_badge: body.status_badge,
        otp_status: body.otp_status
      });

      if (body.closeSockets) {
        for (const ws of this.ctx.getWebSockets()) {
          try {
            ws.close(1000, 'Delivered');
          } catch {
            // ignore
          }
        }
      }

      return Response.json({ ok: true });
    }

    const stored = this.latest || (await this.ctx.storage.get<TrackingTelemetry>('telemetry'));
    return Response.json({ telemetry: stored || null });
  }

  webSocketClose(_ws: WebSocket): void {
    // handled automatically by hibernation runtime
  }
}
