import { NavLink as RouterNavLink, NavLinkProps } from "react-router-dom";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";

interface NavLinkCompatProps extends Omit<NavLinkProps, "className"> {
  className?: string;
  activeClassName?: string;
  pendingClassName?: string;
}

const NavLink = forwardRef<HTMLAnchorElement, NavLinkCompatProps>(
  (
    {
      className,
      activeClassName,
      pendingClassName,
      to,
      isActive: isActiveProp,
      end,
      replace,
      relative,
      state,
      preventScrollReset,
      reloadDocument,
      viewTransition,
      ...rest
    },
    ref
  ) => {
    return (
      <RouterNavLink
        ref={ref}
        to={to}
        end={end}
        replace={replace}
        relative={relative}
        state={state}
        preventScrollReset={preventScrollReset}
        reloadDocument={reloadDocument}
        viewTransition={viewTransition}
        isActive={isActiveProp}
        className={({ isActive, isPending }) =>
          cn(className, isActive && activeClassName, isPending && pendingClassName)
        }
        {...rest}
      />
    );
  },
);

NavLink.displayName = "NavLink";

export { NavLink };
