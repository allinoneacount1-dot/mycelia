import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[62svh] w-full max-w-[46rem] flex-col justify-center gap-5 px-gutter py-bay">
      <p className="label flex items-center gap-2 text-lumin-deep">
        <span aria-hidden="true" className="inline-block h-px w-8 bg-lumin-dim" />
        404
      </p>
      <h1 className="font-display text-4xl font-medium leading-tight text-ink">Nothing at this depth</h1>
      <p className="max-w-[52ch] text-md leading-relaxed text-ink-2">
        That address does not correspond to anything Mycelia measures. The instrument has four
        readings: the soil column, the occurrence record, the seismic floor, and the method behind
        them.
      </p>
      <div className="flex flex-wrap gap-2">
        <Link to="/" className="btn btn--primary">
          <Icon name="strata" size={14} />
          The soil column
        </Link>
        <Link to="/method" className="btn">
          Method
        </Link>
      </div>
    </div>
  );
}
