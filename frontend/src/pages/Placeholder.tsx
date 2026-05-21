import Header from '../components/layout/Header';

interface PlaceholderProps {
  title: string;
}

export default function Placeholder({ title }: PlaceholderProps) {
  return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={[]} showActions={false} />
      <div className="flex-1 flex items-center justify-center ml-[200px]">
        <div className="text-center">
          <h2 className="text-text-primary text-xl font-semibold mb-2">{title}</h2>
          <p className="text-text-secondary text-sm">Coming soon.</p>
        </div>
      </div>
    </div>
  );
}
