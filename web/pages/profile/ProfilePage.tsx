import { createMemo, createSignal, flush, onCleanup, Show, untrack } from 'solid-js';
import { api } from '../../api/client.ts';
import { AvatarPic } from '../../trainer/AvatarPic.tsx';
import { ContributorBadge } from '../../trainer/ContributorBadge.tsx';
import { LoadingScreen, loadingTextFor } from '../../ui/LoadingScreen.tsx';
import { loadAchievements, type TrainerProgress } from '../home/achievements.ts';
import { skinName, trainerLabel } from '../../trainer/trainers.ts';
import { canSignInElsewhere, me, setMe } from '../../auth/session.ts';
import { toast } from '../../state/toast.ts';
import { SignedIn } from '../home/SignedIn.tsx';
import { AccountButton, AccountDialog } from './AccountDialog.tsx';
import { ProfileShopContext, type ProfileShop, type ShopModal } from './profile.ts';
import { familyMembers, itemLabel, versionState, type Shop, type ShopContext, type ShopItem } from './shop.ts';
import { ShopDialog } from './ShopDialog.tsx';
import { ShopSection } from './ShopSection.tsx';
import { ThemeSection } from './ThemeSection.tsx';

const PROFILE_TITLE = 'Perfil · Token Clash';
const LOADING_TEXT = loadingTextFor('/perfil');

function ProfileHead(props: { needsPassword: boolean; onAccount: () => void }) {
  const avatar = () => me()?.avatar ?? '';
  return (
    <section class="card shop-head profile-head">
      <div class="profile-identity">
        <AvatarPic avatar={me()?.avatar} size="lg" frame={me()?.frame} />
        <div class="profile-who">
          <div class="profile-name-line">
            <h1>{me()?.name}</h1>
            <ContributorBadge trainer={me()} />
          </div>
          <div class="row profile-meta">
            <span class="trainer-title skin-title" data-tip={trainerLabel(avatar())}>
              {skinName(avatar())}
            </span>
            <span class="chip">
              <span class="w">{`${me()?.wins ?? 0}V`}</span>
              {' · '}
              <span class="l">{`${me()?.losses ?? 0}D`}</span>
            </span>
          </div>
        </div>
      </div>
      <AccountButton needsPassword={props.needsPassword} onOpen={props.onAccount} />
    </section>
  );
}

interface ProfileDialogs {
  profile: ProfileShop;
  modal: () => ShopModal | null;
  bindDialog: (dialog: HTMLDialogElement) => void;
  forget: () => void;
}

function createProfileShop(shop: () => Shop, setShop: (next: Shop) => void, progress: () => Map<string, TrainerProgress>): ProfileDialogs {
  const [modal, setModal] = createSignal<ShopModal | null>(null);
  let dialog: HTMLDialogElement | undefined;
  const context = createMemo((): ShopContext => ({ shop: shop(), progress: progress(), avatar: me()?.avatar ?? '' }));
  const profile: ProfileShop = {
    context,
    open(next) {
      setModal(next);
      flush();
      if (dialog && !dialog.open) dialog.showModal();
    },
    openFamily(base, focus = null) {
      const shown = focus ?? familyMembers(context(), base).find((item) => versionState(context(), item) === 'locked')?.key ?? base;
      profile.open({ kind: 'family', base, focus: shown });
    },
    close: () => dialog?.close(),
    refresh(next) {
      setShop(next);
      const user = me();
      if (user) setMe({ ...user, shop: { balance: next.balance, earned: next.earned, spent: next.spent, owned: next.owned, equipped: next.equipped }, frame: next.equipped.frame, avatar: next.avatar });
    },
    async equip(item: ShopItem) {
      try {
        if (item.kind === 'trainer') {
          const { avatar } = await api<{ avatar: string }>('/api/me/look', { method: 'PUT', body: { avatar: item.key } });
          profile.refresh({ ...shop(), avatar });
        } else profile.refresh((await api<{ shop: Shop }>('/api/me/equip', { method: 'PUT', body: { kind: item.kind, key: item.free ? null : item.key } })).shop);
        toast(`Equipaste ${itemLabel(item)}`);
      } catch (failure) {
        toast((failure as Error).message);
      }
    },
  };
  return { profile, modal, bindDialog: (element) => (dialog = element), forget: () => setModal(null) };
}

function Profile(props: { shop: Shop }) {
  const [shop, setShop] = createSignal<Shop>(props.shop);
  const [progress, setProgress] = createSignal(new Map<string, TrainerProgress>());
  const [needsPassword, setNeedsPassword] = createSignal(untrack(() => !canSignInElsewhere(me())));
  const dialogs = createProfileShop(shop, setShop, progress);
  let accountDialog: HTMLDialogElement | undefined;
  let alive = true;
  onCleanup(() => (alive = false));
  const user = untrack(me);
  if (user)
    void loadAchievements(user).then((sprites) => {
      if (alive && sprites) setProgress(new Map(sprites.map((sprite) => [sprite.key, sprite])));
    });
  return (
    <ProfileShopContext value={dialogs.profile}>
      <ProfileHead needsPassword={needsPassword()} onAccount={() => accountDialog?.showModal()} />
      <ThemeSection />
      <ShopSection />
      <ShopDialog modal={dialogs.modal()} ref={dialogs.bindDialog} onClose={dialogs.forget} />
      <AccountDialog ref={(dialog) => (accountDialog = dialog)} onClose={() => setNeedsPassword(!canSignInElsewhere(me()))} />
    </ProfileShopContext>
  );
}

type ShopView = { phase: 'loading' } | { phase: 'failed'; message: string } | { phase: 'ready'; shop: Shop };

function SignedInProfile() {
  document.title = PROFILE_TITLE;
  const [view, setView] = createSignal<ShopView>({ phase: 'loading' });
  let alive = true;
  onCleanup(() => (alive = false));
  api<{ shop: Shop }>('/api/shop').then(
    ({ shop }) => alive && setView({ phase: 'ready', shop }),
    (failure: Error) => alive && setView({ phase: 'failed', message: failure.message }),
  );
  const ready = createMemo(() => {
    const shown = view();
    return shown.phase === 'ready' ? shown.shop : undefined;
  });
  const failure = createMemo(() => {
    const shown = view();
    return shown.phase === 'failed' ? shown.message : undefined;
  });
  return (
    <Show
      when={ready()}
      keyed
      fallback={
        <Show when={failure()} fallback={<LoadingScreen text={LOADING_TEXT} />}>
          {(message) => (
            <div class="card banner">
              <h2>No pude abrir tu perfil</h2>
              <p class="muted">{message()}</p>
            </div>
          )}
        </Show>
      }
    >
      {(loaded) => <Profile shop={loaded} />}
    </Show>
  );
}

export function ProfilePage() {
  document.title = PROFILE_TITLE;
  return (
    <SignedIn loadingText={LOADING_TEXT}>
      <SignedInProfile />
    </SignedIn>
  );
}
