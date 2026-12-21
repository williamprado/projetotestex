import TutorialVideo from "../../models/TutorialVideo";
import { validateGuideVideo, ensureGuideCategory } from "./GuidePolicy";

const CreateTutorialVideoService = async (input: any): Promise<TutorialVideo> => {
  const values = validateGuideVideo(input);
  await ensureGuideCategory(values.categoryId);
  return TutorialVideo.create({ ...values, videoUrl: values.videoUrl || "", companyId: input.companyId, userId: input.userId,
    isActive: values.isActive === undefined ? true : values.isActive, viewsCount: 0 });
};
export default CreateTutorialVideoService;
