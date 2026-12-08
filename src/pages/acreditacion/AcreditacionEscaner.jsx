import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { io } from 'socket.io-client'
import { LogOut, ScanLine, Users, CheckCircle2, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { escanearQr, getSnapshotOffline, acreditarGrupal } from '@/api/acreditacion.api'
import {
  esErrorDeRed, escanearOffline, enviarCola, guardarSnapshot, leerCola,
} from '@/lib/acreditacionOffline'
import { AcreditacionResultado } from '@/pages/acreditacion/AcreditacionResultado'

export function AcreditacionEscaner({ evento, sesion, onCerrarSesion }) {
  const [resultado, setResultado] = useState(null)
  const [escaneando, setEscaneando] = useState(false)
  const [totalAcreditados, setTotalAcreditados] = useState(0)
  const [ultimoCheckin, setUltimoCheckin] = useState(null)
  const [online, setOnline] = useState(navigator.onLine)
  const [pendientes, setPendientes] = useState(() => leerCola(evento.id).length)

  const scannerRef = useRef(null)
  const procesandoRef = useRef(false)
  const mountedRef = useRef(false)
  const SOCKET_URL = import.meta.env.VITE_API_URL?.replace('/api/v1', '') ?? 'http://localhost:3000'

  // Socket.IO — una sola conexión durante toda la vida del componente
  useEffect(() => {
    const socket = io(SOCKET_URL, { transports: ['websocket'] })
    socket.emit('unirse_evento', evento.id)
    socket.on('checkin:nuevo', (data) => {
      setTotalAcreditados(data.totalAcreditados)
      setUltimoCheckin(data)
    })
    return () => socket.disconnect()
  }, [evento.id])

  // Sincronización offline: al abrir y cada vez que vuelve la señal,
  // primero manda la cola y después baja la copia local actualizada.
  useEffect(() => {
    async function sincronizar() {
      setOnline(navigator.onLine)
      try {
        const enviados = await enviarCola(evento.id, sesion.id, acreditarGrupal)
        if (enviados) toast.success(`${enviados} acreditación${enviados !== 1 ? 'es' : ''} pendiente${enviados !== 1 ? 's' : ''} enviada${enviados !== 1 ? 's' : ''}.`)
        guardarSnapshot(evento.id, await getSnapshotOffline({ eventoId: evento.id, acreditadorId: sesion.id }))
      } catch { /* sin señal: se reintenta en el próximo 'online' */ }
      setPendientes(leerCola(evento.id).length)
    }
    const offline = () => setOnline(false)
    sincronizar()
    window.addEventListener('online', sincronizar)
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('online', sincronizar)
      window.removeEventListener('offline', offline)
    }
  }, [evento.id, sesion.id])

  // Scanner — una sola instancia, nunca se destruye
  useEffect(() => {
    if (mountedRef.current) return
    mountedRef.current = true

    const scanner = new Html5Qrcode('qr-reader')
    scannerRef.current = scanner

    scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 250, height: 250 } },
      async (qrText) => {
        if (procesandoRef.current) return
        procesandoRef.current = true
        try {
          await scanner.pause(true)
          setEscaneando(false)
          let data
          try {
            data = await escanearQr({ qr: qrText, eventoId: evento.id })
          } catch (err) {
            if (!esErrorDeRed(err)) throw err
            data = await escanearOffline(qrText, evento.id)
            if (!data) throw Object.assign(new Error('offline'), { offlineNoEncontrado: true })
          }
          setResultado(data)
        } catch (err) {
          procesandoRef.current = false
          const status = err?.response?.status
          if (err.offlineNoEncontrado) {
            toast.error('Sin conexión: este QR no está en la copia descargada.')
          } else if (status === 404) {
            toast.error('QR no válido para este evento.')
          } else if (status === 402) {
            const { message, monto } = err.response.data.error
            toast.error(`${message} Monto: $${parseFloat(monto).toLocaleString('es-AR')}`, {
              duration: 8000,
            })
          } else {
            toast.error('Error al leer el QR.')
          }
          scanner.resume()
          setEscaneando(true)
        }
      },
      () => { }
    )
      .then(() => setEscaneando(true))
      .catch(() => toast.error('No pudimos acceder a la cámara.'))

    return () => {
      try {
        const state = scanner.getState()
        if (state === 2 || state === 3) scanner.stop().catch(() => { })
        scanner.clear()
      } catch { }
    }
  }, [])

  function handleVolver() {
    procesandoRef.current = false
    setResultado(null)
    setPendientes(leerCola(evento.id).length)
    // Reanudar el scanner pausado
    try {
      scannerRef.current?.resume()
      setEscaneando(true)
    } catch { }
  }

  function handleCerrarSesion() {
    try {
      const state = scannerRef.current?.getState()
      if (state === 2 || state === 3) {
        scannerRef.current?.stop().catch(() => { })
      }
      scannerRef.current?.clear()
    } catch { }
    onCerrarSesion()
  }

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <p className="text-xs text-muted-foreground">Acreditando en</p>
          <p className="text-sm font-medium text-foreground">{evento.nombre}</p>
        </div>
        <div className="flex items-center gap-3">
          {(!online || pendientes > 0) && (
            <div className="flex items-center gap-1.5 text-xs text-warning">
              {!online && <WifiOff className="h-4 w-4" />}
              {!online && 'Sin conexión'}
              {!online && pendientes > 0 && ' · '}
              {pendientes > 0 && `${pendientes} pendiente${pendientes !== 1 ? 's' : ''}`}
            </div>
          )}
          {totalAcreditados > 0 && (
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Users className="h-4 w-4" />
              {totalAcreditados} acreditados
            </div>
          )}
          <Button variant="ghost" size="sm" onClick={handleCerrarSesion} className="gap-1.5">
            <LogOut className="h-4 w-4" />
            Salir
          </Button>
        </div>
      </header>

      {/* El div del scanner siempre está en el DOM — solo se oculta */}
      <div
        className={resultado ? 'hidden' : 'flex flex-1 flex-col items-center justify-center gap-6 p-6'}
      >
        <div className="text-center">
          <ScanLine className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">
            Apuntá la cámara al QR del participante
          </p>
          <p className="text-xs text-muted-foreground">
            {sesion.nombre} {sesion.apellido}
          </p>
        </div>

        {escaneando && (
          <p className="text-xs text-muted-foreground animate-pulse">
            Cámara activa — apuntá al QR
          </p>
        )}

        <div
          id="qr-reader"
          className="w-full max-w-sm overflow-hidden rounded-xl border border-border"
          style={{ minHeight: '300px' }}
        />

        {ultimoCheckin && (
          <Card className="w-full max-w-sm">
            <CardContent className="flex items-center gap-3 py-3">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {ultimoCheckin.tipo === 'grupal'
                    ? `Grupo de ${ultimoCheckin.cantidad} acreditado`
                    : `${ultimoCheckin.nombre} ${ultimoCheckin.apellido}`}
                </p>
                <p className="text-xs text-muted-foreground">Último check-in</p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {resultado && (
        <AcreditacionResultado
          resultado={resultado}
          sesion={sesion}
          evento={evento}
          onVolver={handleVolver}
        />
      )}
    </div>
  )
}