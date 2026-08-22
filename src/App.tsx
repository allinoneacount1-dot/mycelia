import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LocationProvider } from './state/LocationContext';
import Descent from './routes/Descent';
import Record from './routes/Record';
import Deep from './routes/Deep';
import Method from './routes/Method';
import NotFound from './routes/NotFound';

/**
 * All four routes load with the shell.
 *
 * They were code-split at first, which cost more than it saved: the three
 * secondary chunks are 4–5 KB gzipped between them, while every direct
 * navigation to one of them painted a placeholder, then swapped in the real
 * page and shoved the footer down the screen — a measured 0.15–0.24 CLS on
 * three of five routes. Thirteen kilobytes is not worth a layout shift the
 * visitor can see, and eager routes make in-app navigation instant.
 */
export default function App() {
  return (
    <BrowserRouter>
      <LocationProvider>
        <ErrorBoundary>
          <Routes>
            <Route element={<Shell />}>
              <Route index element={<Descent />} />
              <Route path="record" element={<Record />} />
              <Route path="deep" element={<Deep />} />
              <Route path="method" element={<Method />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </ErrorBoundary>
      </LocationProvider>
    </BrowserRouter>
  );
}
