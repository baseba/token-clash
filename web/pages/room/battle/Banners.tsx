export function Banner(props: { title: string; text: string; action: string; primary?: boolean }) {
  return (
    <div class="card banner">
      <h2>{props.title}</h2>
      <p class="muted">{props.text}</p>
      <a class={props.primary === false ? 'btn' : 'btn primary'} href="/" data-link="">
        {props.action}
      </a>
    </div>
  );
}

export const NotFoundBanner = (props: { message: string }) => <Banner title="No encontré esa batalla" text={props.message} action="Ir al inicio" primary={false} />;

export const ExpiredBanner = () => <Banner title="Sala vencida" text="Pasaron 20 minutos sin que empezara la pelea, así que se cerró sola." action="Buscar otra sala" />;

export const AbandonedBanner = () => <Banner title="Esta batalla se cortó" text="El servidor se reinició a mitad de la pelea. Busca rival de nuevo desde el inicio." action="Ir al inicio" />;

export const RoomClosedBanner = (props: { hostName: string; mine: boolean }) => (
  <Banner title="Sala cerrada" text={props.mine ? 'Cerraste esta sala o entraste a otra pelea.' : `${props.hostName} cerró la sala antes de que alguien entrara.`} action={props.mine ? 'Ir al inicio' : 'Buscar otra sala'} />
);
