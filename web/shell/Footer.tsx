const FIRST_PR_GUIDE_URL = 'https://github.com/baseba/token-clash/blob/main/README.md#tu-primer-pr';
const FEEDBACK = '¿Encontraste un bug o quieres proponer una mejora?';

function Feedback() {
  let dialog!: HTMLDialogElement;
  return (
    <section class="feedback">
      <button class="feedback-btn" onClick={() => dialog.showModal()}>
        <span class="feedback-icon" aria-hidden="true">?</span>
        {FEEDBACK}
      </button>
      <dialog ref={dialog} class="feedback-dialog" aria-label={FEEDBACK} onClick={(event) => event.target === dialog && dialog.close()}>
        <img src="/hazlo-tu.png" alt="Hazlo tú HDTPM, que aquí nadie es tu empleado" width="498" height="491" />
        <p class="feedback-guide">
          El código es público.{' '}
          <a href={FIRST_PR_GUIDE_URL} target="_blank" rel="noopener">
            Aprende a hacer un fork y subir tu PR<span aria-hidden="true"> →</span>
          </a>
        </p>
        <button class="btn sm" autofocus onClick={() => dialog.close()}>
          Ok
        </button>
      </dialog>
    </section>
  );
}

export function Footer() {
  return (
    <footer class="credits">
      <p>
        Datos y sprites de{' '}
        <a href="https://pokeapi.co" rel="noopener" target="_blank">
          PokeAPI
        </a>
      </p>
      <Feedback />
    </footer>
  );
}
