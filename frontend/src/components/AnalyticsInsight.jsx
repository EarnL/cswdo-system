import React from 'react';

function AnalyticsInsight({
  as: Component = 'button',
  insight,
  onOpen,
  children,
  className = '',
  disabled = false,
  ...props
}) {
  const interactive = Boolean(insight && onOpen && !disabled);
  const componentProps = {
    className: `${className} ${interactive ? 'cursor-pointer analytics-clickable' : ''}`.trim(),
    ...props,
  };

  if (Component === 'button') {
    componentProps.type = props.type || 'button';
    componentProps.disabled = disabled;
  }

  if (interactive) {
    if (Component !== 'button' && Component !== 'a') {
      componentProps.role = props.role || 'button';
      componentProps.tabIndex = props.tabIndex ?? 0;
      componentProps.onKeyDown = (event) => {
        props.onKeyDown?.(event);
        if (!event.defaultPrevented && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          event.stopPropagation();
          onOpen(insight);
        }
      };
    }
    componentProps.onClick = (event) => {
      props.onClick?.(event);
      if (!event.defaultPrevented) {
        event.stopPropagation();
        onOpen(insight);
      }
    };
    componentProps.title = props.title || 'Click for explanation';
  }

  return <Component {...componentProps}>{children}</Component>;
}

export default AnalyticsInsight;
