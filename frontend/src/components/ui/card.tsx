import { cn } from "@/lib/utils";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  className?: string;
}

export function Card({ children, className, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[12px] border border-[#e5e7eb] bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.04),0_1px_3px_rgba(15,23,42,0.03)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className, ...props }: CardProps) {
  return <div className={cn("flex flex-col gap-1 p-5 pb-3", className)} {...props}>{children}</div>;
}

export function CardTitle({ children, className, ...props }: CardProps) {
  return <h3 className={cn("font-semibold text-base leading-none", className)} {...props}>{children}</h3>;
}

export function CardDescription({ children, className, ...props }: CardProps) {
  return <p className={cn("text-sm text-muted-foreground", className)} {...props}>{children}</p>;
}

export function CardContent({ children, className, ...props }: CardProps) {
  return <div className={cn("p-5 pt-0", className)} {...props}>{children}</div>;
}

export function CardFooter({ children, className, ...props }: CardProps) {
  return <div className={cn("flex items-center p-5 pt-0", className)} {...props}>{children}</div>;
}
