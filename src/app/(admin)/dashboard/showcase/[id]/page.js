import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FiArrowLeft, FiEye } from 'react-icons/fi';
import ProjectEditor from '@/components/analytics/ProjectEditor';
import { updateProjectAction } from '@/lib/content/showcaseActions';
import { getProject } from '@/lib/content/showcaseStore';
import { listImages } from '@/lib/content/media';

export const dynamic = 'force-dynamic';

export default async function EditProject({ params }) {
    await requireAdminPage();
    const { id } = await params;
    const project = getProject(Number(id));
    if (!project) notFound();
    const images = listImages();

    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <Link href="/dashboard/showcase" className="an-back"><FiArrowLeft aria-hidden="true" /> Zur Übersicht</Link>
                    <h1>Projekt bearbeiten</h1>
                    <p>{project.name}</p>
                </div>
                {/* Echte Showcase-Seite inkl. inaktiver Projekte, gespeicherter Stand. */}
                <a href={`/showcase?preview=1#project-${project.id}`} target="_blank" rel="noopener"
                   className="an-btn-secondary"><FiEye aria-hidden="true" /> Vorschau</a>
            </div>
            <ProjectEditor action={updateProjectAction} project={project} images={images} />
        </div>
    );
}
