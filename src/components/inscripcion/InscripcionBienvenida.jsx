import { ClipboardList } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InscripcionStepLayout } from '@/components/inscripcion/InscripcionStepLayout'
import { calcularPasos, PASO_LABELS } from '@/hooks/useInscripcionWizard'
import { formatoPesos } from '@/lib/costoEvento'

const PASO_DESCRIPCION = {
  datos_personales: 'Nombre, DNI, email y fecha de nacimiento.',
  grupo: 'Sumarte a un grupo, crear uno o inscribirte individualmente.',
  talleres: 'Elegir los talleres a los que querés ir.',
  formulario: 'Algunas preguntas del organizador.',
  documentacion: 'Subir la documentación que pide el evento.',
  pago: 'Elegir cómo pagar y, si querés, subir el comprobante.',
}

// config_ficha_medica / config_certificado: 'no' o combinación de menores | mayores | todos | referentes
function aQuienes(config) {
  if (config.includes('todos')) return null
  const partes = [
    config.includes('menores') && 'menores de 18',
    config.includes('mayores') && 'mayores de 18',
    config.includes('referentes') && 'referentes de grupo',
  ].filter(Boolean)
  return partes.length ? `solo ${partes.join(' y ')}` : null
}

function itemsParaPreparar(evento) {
  const configFicha = evento.config_ficha_medica || evento.configFichaMedica || 'no'
  const configCert = evento.config_certificado || evento.configCertificado || 'no'
  const porZona = Boolean(evento.tiene_precio_por_zona || evento.tienePrecioPorZona)
  const costo = parseFloat(evento.costo ?? 0)

  const items = [{ titulo: 'DNI y fecha de nacimiento' }]
  if (configFicha !== 'no') items.push({ titulo: 'Datos de salud para la ficha médica', detalle: aQuienes(configFicha) })
  if (configCert !== 'no') items.push({ titulo: 'Certificado (archivo o foto)', detalle: aQuienes(configCert) })
  if (evento.requiere_autorizacion_menores || evento.requiereAutorizacionMenores) {
    items.push({ titulo: 'Autorización firmada por madre, padre o tutor', detalle: 'solo si sos menor de 18' })
  }
  if (evento.solicita_contacto_emergencia || evento.solicitaContactoEmergencia) {
    items.push({ titulo: 'Nombre y teléfono de un contacto de emergencia' })
  }
  if (porZona || costo > 0) {
    items.push({
      titulo: porZona ? 'El pago de la inscripción (el costo depende de tu zona)' : `El pago de la inscripción: ${formatoPesos(costo)}`,
      detalle: 'el comprobante de transferencia lo podés subir ahora o después',
    })
  }
  return items
}

export function InscripcionBienvenida({ evento, onEmpezar }) {
  const pasos = calcularPasos(evento, {}).filter((p) => p !== 'confirmacion')
  const items = itemsParaPreparar(evento)

  return (
    <InscripcionStepLayout evento={evento} titulo="Antes de empezar">
      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">Estos son los pasos de la inscripción</p>
        <ol className="space-y-2">
          {pasos.map((paso, i) => (
            <li key={paso} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-border text-xs font-medium text-muted-foreground">
                {i + 1}
              </span>
              <div className="text-sm">
                <p className="font-medium text-foreground">{PASO_LABELS[paso]}</p>
                <p className="text-muted-foreground">{PASO_DESCRIPCION[paso]}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="space-y-2 rounded-lg bg-muted/60 p-4">
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          <ClipboardList className="h-4 w-4" />
          Tené a mano
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {items.map((item) => (
            <li key={item.titulo}>
              <span className="text-foreground">{item.titulo}</span>
              {item.detalle && ` (${item.detalle})`}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Algunos pasos dependen de tu edad o de tu rol en el grupo, así que puede que no te aparezcan todos.
        </p>
      </div>

      <Button className="w-full" onClick={onEmpezar}>
        Empezar inscripción
      </Button>
    </InscripcionStepLayout>
  )
}
