import BlogClient from "@/components/blog/BlogClient";
import JsonLd from "@/components/seo/JsonLd";
import { pageMetadata, blogSchema, breadcrumbSchema, ogImageUrl } from "@/lib/seo";
import { getPosts } from "@/lib/content/postsStore";
import { getCategories } from "@/lib/content/categoriesStore";

// Inhalte kommen aus content.db (admin-editierbar). `publicOnly` blendet
// Entwürfe aus — auf der öffentlichen Seite erscheinen nur aktive Beiträge.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
    title: 'Blog – Shopware, Webentwicklung & E-Commerce',
    description: 'Blog von René van Dinter: Shopware-6-Plugins und Storefront-Performance, React und Next.js, Docker im Entwickler-Alltag, Barrierefreiheit und Datenschutz im E-Commerce sowie KI in der Entwicklung.',
    path: '/blog',
    image: ogImageUrl('Blog', 'René van Dinter'),
});

export default function Blog() {
    const posts = getPosts({ type: 'blog', publicOnly: true });
    const categories = getCategories({ publicOnly: true });
    return (
        <>
            <JsonLd data={[
                blogSchema(posts),
                breadcrumbSchema([{ name: 'Blog', path: '/blog' }]),
            ]} />
            <BlogClient posts={posts} categories={categories} />
        </>
    );
}
