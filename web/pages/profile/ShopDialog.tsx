import { createSignal, Show } from 'solid-js';
import { api } from '../../api/client.ts';
import { Glyph } from '../../ui/Glyph.tsx';
import { tokensM } from '../../lib/format.ts';
import { glyphs } from '../../served.ts';
import { music } from '../../state/audio.ts';
import { toast } from '../../state/toast.ts';
import { Renamed, RenameConfirm } from './AccountDialog.tsx';
import { BallPreview } from './BallPreview.tsx';
import { useProfileShop, type ShopModal } from './profile.ts';
import { ShopPreview } from './ShopCards.tsx';
import { itemLabel, rarityLabel, type Shop, type ShopItem } from './shop.ts';
import { TrainerFamilyDialog } from './TrainerFamilyDialog.tsx';

function BuyConfirm(props: { item: ShopItem }) {
  const profile = useProfileShop();
  const [buying, setBuying] = createSignal(false);
  const buy = async () => {
    setBuying(true);
    try {
      profile.refresh((await api<{ shop: Shop }>('/api/shop/buy', { method: 'POST', body: { item: props.item.id } })).shop);
      void music.ui('buy');
      profile.close();
      toast([glyphs.glyph('cart'), ` Compraste ${itemLabel(props.item)}`]);
    } catch (failure) {
      toast((failure as Error).message);
      setBuying(false);
    }
  };
  return (
    <div class="confirm-body buy-confirm">
      <div class={`shop-confirm-preview kind-${props.item.kind}`}>
        <ShopPreview item={props.item} />
      </div>
      <div class="buy-head">
        <Show when={props.item.rarity}>{(rarity) => <span class={`rarity-tag rarity-${rarity()}`}>{rarityLabel(rarity())}</span>}</Show>
        <h2>{itemLabel(props.item)}</h2>
        <p>{props.item.desc}</p>
      </div>
      <dl class="buy-summary">
        <div>
          <dt>Precio</dt>
          <dd>
            <Glyph name="coin" />
            {` ${tokensM(props.item.price)}`}
          </dd>
        </div>
        <div>
          <dt>Saldo después</dt>
          <dd>{tokensM(profile.context().shop.balance - props.item.price)}</dd>
        </div>
      </dl>
      <div class="confirm-actions buy-actions">
        <button class="btn" type="button" autofocus onClick={() => profile.close()}>
          Cancelar
        </button>
        <button class="btn primary" type="button" disabled={buying()} onClick={buy}>
          Comprar
        </button>
      </div>
    </div>
  );
}

function ModalBody(props: { modal: ShopModal }) {
  const modal = props.modal;
  switch (modal.kind) {
    case 'buy':
      return <BuyConfirm item={modal.item} />;
    case 'ball':
      return <BallPreview item={modal.item} picked={modal.picked} />;
    case 'family':
      return <TrainerFamilyDialog base={modal.base} focus={modal.focus} />;
    case 'rename':
      return <RenameConfirm name={modal.name} />;
    case 'renamed':
      return <Renamed oldName={modal.oldName} />;
  }
}

export function ShopDialog(props: { modal: ShopModal | null; ref: (dialog: HTMLDialogElement) => void; onClose: () => void }) {
  return (
    <dialog ref={props.ref} class="info-dlg confirm-dlg" onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()} onClose={() => props.onClose()}>
      <Show when={props.modal} keyed>
        {(modal) => <ModalBody modal={modal} />}
      </Show>
    </dialog>
  );
}
