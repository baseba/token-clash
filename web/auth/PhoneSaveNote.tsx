import { Glyph } from '../ui/Glyph.tsx';

export const isPhone = (): boolean => matchMedia('(max-width: 640px)').matches;

export function PhoneSaveNote() {
  return (
    <div class="phone-save-note">
      <Glyph name="laptop" />
      <p>
        <b>El save se sube desde el computador. </b>
        PokeTokenBar guarda tu save en el Mac: abre Token Clash ahí para subirlo o actualizarlo. Desde el celular puedes entrar con tu nombre y contraseña y jugar con el save que ya subiste.
      </p>
    </div>
  );
}
