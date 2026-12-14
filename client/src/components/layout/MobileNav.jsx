import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';
import { ADMIN_NAV_ITEMS, getNavForViewer } from '../../utils/constants';

export default function MobileNav() {
  const { isAdmin, isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  if (isAdmin) {
    return (
      <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-border-subtle bg-white p-2 lg:hidden" aria-label="Mobile admin navigation">
        <label className="mx-auto flex max-w-lg items-center gap-3 px-2 text-sm font-semibold text-text-primary">
          Admin tools
          <select
            className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-border-subtle bg-white px-2"
            value={ADMIN_NAV_ITEMS.some((item) => item.path === pathname) ? pathname : ""}
            onChange={(event) => navigate(event.target.value)}
          >
            <option value="" disabled>Choose a page</option>
            {ADMIN_NAV_ITEMS.map((item) => <option key={item.path} value={item.path}>{item.label}</option>)}
          </select>
        </label>
      </nav>
    );
  }

  const items = getNavForViewer(isAuthenticated).mobile;

  // Four equal columns keep every item the same width and prevent horizontal
  // scrolling at narrow widths. Labels truncate instead of widening the bar.
  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 w-full bg-white border-t border-border-subtle grid grid-cols-4 py-2 z-50"
      aria-label="Mobile navigation"
    >
      {items.map(function (item) {
        return (
          <NavLink
            key={item.path}
            to={item.path}
            end={Boolean(item.end)}
            className={function (props) {
              return (
                'flex min-w-0 flex-col items-center gap-1 px-1 py-1.5 rounded-lg text-center ' +
                (props.isActive ? 'text-primary' : 'text-text-secondary')
              );
            }}
          >
            {function (props) {
              return (
                <React.Fragment>
                  <span
                    className="material-symbols-outlined text-[22px]"
                    data-catalog-symbol={item.icon}
                    style={props.isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span className={'w-full truncate text-[10px] ' + (props.isActive ? 'font-bold' : 'font-medium')}>
                    {item.label}
                  </span>
                </React.Fragment>
              );
            }}
          </NavLink>
        );
      })}
    </nav>
  );
}
