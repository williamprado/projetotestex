import AppError from "../../errors/AppError";
import Appointment from "../../models/Appointment";
import UserSchedule from "../../models/UserSchedule";
import UserScheduleUser from "../../models/UserScheduleUser";

const DeleteUserScheduleService = async (
  id: string | number,
  companyId: number
): Promise<void> => {
  const schedule = await UserSchedule.findOne({
    where: { id, companyId }
  });

  if (!schedule) {
    throw new AppError("Agenda não encontrada", 404);
  }

  // FK appointments.schedule_id -> user_schedules: sem tratamento, o destroy
  // estoura SequelizeForeignKeyConstraintError e a UI mostra o erro genérico
  // "Alguma informação relacionada não foi encontrada ou é inválida".
  const appointmentCount = await Appointment.count({
    where: { scheduleId: schedule.id, companyId }
  });
  if (appointmentCount > 0) {
    throw new AppError(
      `Esta agenda possui ${appointmentCount} compromisso(s) registrado(s). Exclua ou transfira os compromissos antes de remover a agenda.`,
      400
    );
  }

  // Vínculos usuário-agenda não têm FK relevante na remoção da agenda, mas
  // ficariam órfãos; remove antes de destruir a agenda.
  await UserScheduleUser.destroy({ where: { userScheduleId: schedule.id } });

  await schedule.destroy();
};

export default DeleteUserScheduleService;
