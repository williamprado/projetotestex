import TutorialVideo from "../../models/TutorialVideo";
import ShowTutorialVideoService from "./ShowTutorialVideoService";
import { validateGuideVideo, ensureGuideCategory } from "./GuidePolicy";

const UpdateTutorialVideoService = async ({ tutorialVideoData, tutorialVideoId, companyId }: {
  tutorialVideoData: any; tutorialVideoId: string | number; companyId: number;
}): Promise<TutorialVideo> => {
  const video = await ShowTutorialVideoService({ id: tutorialVideoId, companyId, includeInactive: true });
  const values = validateGuideVideo(tutorialVideoData, video);
  await ensureGuideCategory(values.categoryId);
  await video.update(values);
  return video;
};
export default UpdateTutorialVideoService;
