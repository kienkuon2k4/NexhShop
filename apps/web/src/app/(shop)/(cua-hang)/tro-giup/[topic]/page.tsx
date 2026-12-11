import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { HELP_ARTICLES } from '@/components/help/topics';
import { HELP_TOPICS, pick, routes } from '@/components/marketplace/routes';

type Props = { params: Promise<{ topic: string }> };

export const generateStaticParams = () => HELP_TOPICS.map(topic => ({ topic }));

async function load(params: Props['params']) {
  const topic = pick(HELP_TOPICS, (await params).topic);
  if (!topic) notFound();
  return { topic, article: HELP_ARTICLES[topic] };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { topic, article } = await load(params);
  return { title: article.title, description: article.summary, alternates: { canonical: routes.help(topic) } };
}

export default async function HelpTopicPage({ params }: Props) {
  const { topic, article } = await load(params);
  return (
    <div className="max-w-5xl mx-auto grid md:grid-cols-[220px_1fr] gap-6 items-start">
      <nav aria-label="Chủ đề trợ giúp" className="bg-white border border-slate-200 rounded-xl p-3 text-sm">
        <Link href={routes.help()} className="block px-3 py-2 font-bold hover:underline">Trung tâm trợ giúp</Link>
        {HELP_TOPICS.map(other => (
          <Link
            key={other}
            href={routes.help(other)}
            aria-current={other === topic ? 'page' : undefined}
            className={`block px-3 py-2 rounded-lg ${other === topic ? 'bg-amber-100 font-bold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            {HELP_ARTICLES[other].title}
          </Link>
        ))}
      </nav>
      <article className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-6">
        <h1 className="text-2xl font-black">{article.title}</h1>
        {article.sections.map(section => (
          <section key={section.heading} className="space-y-2">
            <h2 className="font-extrabold">{section.heading}</h2>
            <div className="text-sm leading-relaxed text-slate-700">{section.body}</div>
          </section>
        ))}
      </article>
    </div>
  );
}
