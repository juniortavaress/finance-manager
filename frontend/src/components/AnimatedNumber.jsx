import { useCountUp } from '../pages/shared/hooks/useCountUp';
import { fmt } from '../pages/shared/utils/format';

export default function AnimatedNumber({ value }) {
  const animated = useCountUp(value);
  return fmt(animated);
}
