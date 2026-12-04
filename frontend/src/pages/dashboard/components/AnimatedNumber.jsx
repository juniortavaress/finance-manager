import { useCountUp } from '../hooks/useCountUp';
import { fmt } from '../../../shared/utils/format';

export default function AnimatedNumber({ value }) {
  const animated = useCountUp(value);
  return fmt(animated);
}
