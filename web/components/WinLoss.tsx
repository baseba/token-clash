export function WinLoss(props: { trainer: { wins: number; losses: number } }) {
  return (
    <span class="record">
      <span class="w">{`${props.trainer.wins}V`}</span> <span class="l">{`${props.trainer.losses}D`}</span>
    </span>
  );
}
