import React from 'react';
import * as Icons from 'lucide-react';

interface ToolIconProps {
  name: string;
  className?: string;
}

export const ToolIcon: React.FC<ToolIconProps> = ({ name, className = 'h-4 w-4' }) => {
  const IconComp = (Icons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[name] ?? Icons.FileText;
  return <IconComp className={className} />;
};
